import { type ChildProcess, spawn } from "node:child_process";
import { EventEmitter } from "node:events";
import { createConnection, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import { mpv } from "./mpv.ts";

export type DeckId = "preview" | "live";

export interface DeckState {
  id: DeckId;
  trackId: string | null;
  position: number;
  duration: number;
  paused: boolean;
  outputId: string;
  /**
   * 0 to 100, as mpv's `volume`.
   */
  volume: number;
  /**
   * Seconds of silence between two songs. Only Live uses it.
   */
  gap: number;
  /**
   * Seconds until the silence ends and the next song starts. 0 when there is no silence.
   */
  gapLeft: number;
}

export interface Output {
  id: string;
  description: string;
}

export interface DeckOptions {
  outputId?: string;
  volume?: number;
  gap?: number;
  /**
   * Extra mpv arguments. Tests pass `--ao=null`, which plays in real time to no device.
   */
  mpvArgs?: string[];
}

interface Reply {
  request_id?: number;
  error?: string;
  data?: unknown;
  event?: string;
  name?: string;
  reason?: string;
}

interface Pending {
  resolve: (data: unknown) => void;
  reject: (error: Error) => void;
}

interface MpvDevice {
  name: string;
  description: string;
}

/**
 * The devices to offer, from mpv's `audio-device-list`.
 *
 * With PipeWire, mpv lists each device twice, as `pipewire/<sink>` and as `pulse/<sink>`,
 * so the `pulse/` copy is hidden. With PipeWire or PulseAudio, the ALSA entries are
 * mostly resampler and bridge plugins, so they are hidden too.
 */
export function visibleOutputs(list: MpvDevice[]): Output[] {
  const pipewireSinks = new Set(
    list
      .filter((device) => device.name.startsWith("pipewire/"))
      .map((device) => device.name.slice(9)),
  );
  const hasSoundServer = list.some((device) => /^(pipewire|pulse)\//.test(device.name));

  return list
    .filter((device) => !(hasSoundServer && device.name.startsWith("alsa")))
    .filter(
      (device) => !(device.name.startsWith("pulse/") && pipewireSinks.has(device.name.slice(6))),
    )
    .map((device) => ({ id: device.name, description: device.description }));
}

/**
 * Position updates go to the browsers at most this often.
 */
const POSITION_INTERVAL = 250;

/**
 * mpv allows up to 130, which distorts. 100 is the volume of the file.
 */
export function clampVolume(volume: number) {
  return Math.round(Math.min(Math.max(volume, 0), 100));
}

/**
 * Whole seconds, up to 5 minutes.
 */
export function clampGap(gap: number) {
  return Math.round(Math.min(Math.max(gap, 0), 300));
}

let started = 0;

/**
 * A new path for each mpv, so a deck never connects to the socket of an older one.
 */
function socketPath(id: DeckId) {
  const name = `local-dj-${process.pid}-${id}-${++started}`;

  return process.platform === "win32" ? `\\\\.\\pipe\\${name}` : join(tmpdir(), `${name}.sock`);
}

async function connect(path: string) {
  for (let attempt = 0; attempt < 100; attempt++) {
    try {
      return await new Promise<Socket>((resolve, reject) => {
        const socket = createConnection(path, () => resolve(socket));

        socket.once("error", reject);
      });
    } catch {
      await sleep(50);
    }
  }

  throw new Error(`mpv did not open its IPC socket at ${path}.`);
}

/**
 * One mpv process that plays one song at a time to one audio device.
 * Preview and Live each have a deck, so each can play to its own device at the same time.
 */
export class Deck extends EventEmitter<{ change: [DeckState]; ended: [] }> {
  readonly state: DeckState;

  #process: ChildProcess;
  #socket: Socket;
  #pending = new Map<number, Pending>();
  #nextRequest = 1;
  #buffer = "";
  #lastPositionEmit = 0;
  #silence: { timer: NodeJS.Timeout; done: (ended: boolean) => void } | undefined;

  private constructor(
    id: DeckId,
    process: ChildProcess,
    socket: Socket,
    options: { outputId: string; volume: number; gap: number },
  ) {
    super();
    this.state = {
      id,
      trackId: null,
      position: 0,
      duration: 0,
      paused: true,
      gapLeft: 0,
      ...options,
    };
    this.#process = process;
    this.#socket = socket;
    socket.setEncoding("utf8");
    socket.on("data", (chunk: string) => this.#receive(chunk));
  }

  static async start(id: DeckId, options: DeckOptions = {}) {
    const path = socketPath(id);
    const outputId = options.outputId ?? "auto";
    const volume = clampVolume(options.volume ?? 100);
    const child = spawn(
      mpv(),
      [
        "--idle=yes",
        "--no-video",
        "--no-terminal",
        "--pause",
        `--audio-device=${outputId}`,
        `--volume=${volume}`,
        `--input-ipc-server=${path}`,
      ].concat(options.mpvArgs ?? []),
      { stdio: "ignore" },
    );

    const failed = new Promise<never>((_, reject) => {
      child.once("error", (error) =>
        reject(
          new Error(
            `Could not start mpv. Install mpv from https://mpv.io/installation/ to play audio. (${error.message})`,
          ),
        ),
      );
    });
    const deck = new Deck(id, child, await Promise.race([connect(path), failed]), {
      outputId,
      volume,
      gap: clampGap(options.gap ?? 0),
    });

    await deck.#command("observe_property", 1, "time-pos");
    await deck.#command("observe_property", 2, "duration");
    await deck.#command("observe_property", 3, "pause");
    await deck.#command("observe_property", 4, "volume");

    return deck;
  }

  #receive(chunk: string) {
    this.#buffer += chunk;

    const lines = this.#buffer.split("\n");

    this.#buffer = lines.pop() ?? "";

    for (const line of lines) {
      if (line.trim()) this.#handle(JSON.parse(line) as Reply);
    }
  }

  #handle(reply: Reply) {
    if (reply.request_id !== undefined) {
      const pending = this.#pending.get(reply.request_id);

      this.#pending.delete(reply.request_id);

      if (reply.error === "success") {
        pending?.resolve(reply.data);
      } else {
        pending?.reject(new Error(`mpv: ${reply.error}`));
      }

      return;
    }

    if (reply.event === "end-file" && reply.reason === "eof") {
      this.emit("ended");

      return;
    }

    if (reply.event !== "property-change") return;

    if (reply.name === "time-pos") {
      this.state.position = typeof reply.data === "number" ? reply.data : 0;

      const now = Date.now();

      if (now - this.#lastPositionEmit < POSITION_INTERVAL) return;

      this.#lastPositionEmit = now;
    } else if (reply.name === "duration" && typeof reply.data === "number") {
      this.state.duration = reply.data;
    } else if (reply.name === "pause") {
      this.state.paused = reply.data === true;
    } else if (reply.name === "volume" && typeof reply.data === "number") {
      this.state.volume = reply.data;
    } else {
      return;
    }

    this.#changed();
  }

  #changed() {
    this.emit("change", this.state);
  }

  #command(...command: unknown[]) {
    const request_id = this.#nextRequest++;

    return new Promise<unknown>((resolve, reject) => {
      this.#pending.set(request_id, { resolve, reject });
      this.#socket.write(`${JSON.stringify({ command, request_id })}\n`);
    });
  }

  async load(track: { id: string; path: string; duration: number }, options: { paused: boolean }) {
    await this.#command("set_property", "pause", options.paused);
    await this.#command("loadfile", track.path, "replace");
    this.state.trackId = track.id;
    this.state.position = 0;
    this.state.duration = track.duration;
    this.state.paused = options.paused;
    this.#changed();
  }

  async setPaused(paused: boolean) {
    await this.#command("set_property", "pause", paused);
    this.state.paused = paused;
    this.#changed();
  }

  async seek(seconds: number) {
    await this.#command("seek", seconds, "absolute");
    this.state.position = seconds;
    this.#changed();
  }

  async setOutput(outputId: string) {
    await this.#command("set_property", "audio-device", outputId);
    this.state.outputId = outputId;
    this.#changed();
  }

  async setVolume(volume: number) {
    const value = clampVolume(volume);

    await this.#command("set_property", "volume", value);
    this.state.volume = value;
    this.#changed();
  }

  setGap(gap: number) {
    this.state.gap = clampGap(gap);
    this.#changed();
  }

  /**
   * Counts down the gap. Resolves `true` when the silence ends, and `false` when
   * `endSilence` stops it first. The gap is read on each tick, so a change applies at once.
   */
  silence() {
    this.endSilence();

    const start = Date.now();

    return new Promise<boolean>((resolve) => {
      const tick = () => {
        this.state.gapLeft = Math.max(0, this.state.gap - (Date.now() - start) / 1000);
        this.#changed();

        if (this.state.gapLeft === 0) this.#finishSilence(true);
      };

      this.#silence = { timer: setInterval(tick, POSITION_INTERVAL), done: resolve };
      tick();
    });
  }

  endSilence() {
    if (!this.#silence) return;

    this.state.gapLeft = 0;
    this.#finishSilence(false);
    this.#changed();
  }

  #finishSilence(ended: boolean) {
    const silence = this.#silence;

    if (!silence) return;

    this.#silence = undefined;
    clearInterval(silence.timer);
    silence.done(ended);
  }

  async stop() {
    await this.#command("stop");
    this.state.trackId = null;
    this.state.position = 0;
    this.state.duration = 0;
    this.state.paused = true;
    this.#changed();
  }

  async outputs() {
    const list = (await this.#command("get_property", "audio-device-list")) as MpvDevice[];

    return visibleOutputs(list);
  }

  close() {
    this.endSilence();
    this.#socket.destroy();
    this.#process.kill();
  }
}
