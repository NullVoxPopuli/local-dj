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
  /**
   * mpv stopped by itself. The deck plays nothing until `restart`.
   */
  crashed: boolean;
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

interface Track {
  id: string;
  path: string;
  duration: number;
}

interface Reply {
  request_id?: number;
  error?: string;
  data?: unknown;
  event?: string;
  name?: string;
  reason?: string;
  file_error?: string;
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
/**
 * The API answers 503 for it: the deck works again after a restart.
 */
export class MpvStopped extends Error {}

/**
 * Starts mpv and connects to its IPC socket.
 */
async function startMpv(id: DeckId, outputId: string, volume: number, mpvArgs: string[]) {
  const path = socketPath(id);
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
    ].concat(mpvArgs),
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

  try {
    return { process: child, socket: await Promise.race([connect(path), failed]) };
  } catch (error) {
    child.kill();
    throw error;
  }
}

/**
 * One mpv process that plays one song at a time to one audio device.
 * Preview and Live each have a deck, so each can play to its own device at the same time.
 */
/**
 * `failed` comes when mpv cannot play the loaded file, with mpv's reason,
 * and whether the file was loaded paused.
 */
export class Deck extends EventEmitter<{
  change: [DeckState];
  ended: [];
  failed: [reason: string, loadedPaused: boolean];
}> {
  readonly state: DeckState;

  #mpvArgs: string[];
  #process!: ChildProcess;
  #socket!: Socket;
  #pending = new Map<number, Pending>();
  #nextRequest = 1;
  #buffer = "";
  #lastPositionEmit = 0;
  #silence: { timer: NodeJS.Timeout; done: (ended: boolean) => void } | undefined;
  #closed = false;
  /**
   * The loaded song, so a restart can load it again.
   */
  #track: Track | undefined;
  #fileLoaded: Pending | undefined;
  #loadedPaused = true;

  private constructor(
    id: DeckId,
    options: { outputId: string; volume: number; gap: number; mpvArgs: string[] },
  ) {
    super();
    this.state = {
      id,
      trackId: null,
      position: 0,
      duration: 0,
      paused: true,
      outputId: options.outputId,
      volume: options.volume,
      gap: options.gap,
      gapLeft: 0,
      crashed: false,
    };
    this.#mpvArgs = options.mpvArgs;
  }

  static async start(id: DeckId, options: DeckOptions = {}) {
    const deck = new Deck(id, {
      outputId: options.outputId ?? "auto",
      volume: clampVolume(options.volume ?? 100),
      gap: clampGap(options.gap ?? 0),
      mpvArgs: options.mpvArgs ?? [],
    });

    await deck.#startMpv();

    return deck;
  }

  get pid() {
    return this.#process.pid;
  }

  async #startMpv() {
    const { process, socket } = await startMpv(
      this.state.id,
      this.state.outputId,
      this.state.volume,
      this.#mpvArgs,
    );

    this.#process = process;
    this.#socket = socket;
    this.#buffer = "";
    socket.setEncoding("utf8");
    socket.on("data", (chunk: string) => this.#receive(chunk));
    socket.on("close", () => this.#lost());
    socket.on("error", (error) =>
      console.error(`The ${this.state.id} deck lost its connection to mpv.`, error),
    );

    await this.#command("observe_property", 1, "time-pos");
    await this.#command("observe_property", 2, "duration");
    await this.#command("observe_property", 3, "pause");
    await this.#command("observe_property", 4, "volume");
  }

  #stopped() {
    return new MpvStopped(`mpv for the ${this.state.id} deck stopped. Restart it.`);
  }

  /**
   * Without this, a request that waits for mpv after mpv stopped would never get an answer.
   */
  #lost() {
    const error = this.#stopped();

    for (const pending of this.#pending.values()) pending.reject(error);

    this.#pending.clear();
    this.#fileLoaded?.reject(error);
    this.#fileLoaded = undefined;

    if (this.#closed) return;

    console.error(`mpv for the ${this.state.id} deck stopped.`);
    this.#process.kill();
    this.state.crashed = true;
    this.endSilence();
    this.#changed();
  }

  #restarting: Promise<void> | undefined;

  /**
   * Starts a new mpv after a crash, with the song that was loaded, at the same position,
   * playing or paused as before. Two pages can ask at once, and one mpv starts.
   */
  restart() {
    if (!this.state.crashed) return Promise.resolve();

    this.#restarting ??= this.#restart().finally(() => (this.#restarting = undefined));

    return this.#restarting;
  }

  async #restart() {
    const { position, paused } = this.state;

    await this.#startMpv();
    this.state.crashed = false;

    if (this.#track) {
      /**
       * mpv refuses a seek before the file is open.
       */
      const opened = new Promise((resolve, reject) => (this.#fileLoaded = { resolve, reject }));

      await this.load(this.#track, { paused: true });
      await opened;
      await this.seek(position);
      await this.setPaused(paused);
    } else {
      this.#changed();
    }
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

    if (reply.event === "file-loaded") {
      this.#fileLoaded?.resolve(undefined);
      this.#fileLoaded = undefined;

      return;
    }

    if (reply.event === "end-file" && reply.reason === "error") {
      const reason = reply.file_error ?? "unknown error";

      this.#fileLoaded?.reject(new Error(`mpv could not open the song: ${reason}.`));
      this.#fileLoaded = undefined;
      this.emit("failed", reason, this.#loadedPaused);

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
    if (this.#socket.destroyed) return Promise.reject(this.#stopped());

    const request_id = this.#nextRequest++;

    return new Promise<unknown>((resolve, reject) => {
      this.#pending.set(request_id, { resolve, reject });
      this.#socket.write(`${JSON.stringify({ command, request_id })}\n`);
    });
  }

  async load(track: Track, options: { paused: boolean }) {
    this.#loadedPaused = options.paused;
    await this.#command("set_property", "pause", options.paused);
    await this.#command("loadfile", track.path, "replace");
    this.#track = track;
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
    this.#track = undefined;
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
    this.#closed = true;
    this.endSilence();
    this.#socket.destroy();
    this.#process.kill();
  }
}
