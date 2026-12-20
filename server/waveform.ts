import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

import { mpv } from "./mpv.ts";

import type { Track } from "./library.ts";

const run = promisify(execFile);

export interface Waveform {
  /**
   * The loudest sample of each slice, from 0 to 255, relative to the loudest slice of the song.
   */
  peaks: number[];
  /**
   * The color of each slice, as `#rrggbb`: red for bass, green for mids, blue for highs.
   */
  colors: string[];
}

export const SLICES = 1000;

const SAMPLE_RATE = 22050;

/**
 * The band edges in Hz. Kick drums and bass lines sit below the first,
 * hi-hats and cymbals above the second.
 */
const BASS_EDGE = 250;
const HIGH_EDGE = 4000;

/**
 * mpv decodes every format it plays, so the waveform needs no other tool.
 * `--untimed` decodes as fast as it can instead of in real time.
 */
async function decode(path: string) {
  const out = join(tmpdir(), `local-dj-${randomBytes(6).toString("hex")}.raw`);

  try {
    await run(mpv(), [
      "--no-config",
      "--no-video",
      "--no-terminal",
      "--ao=pcm",
      `--ao-pcm-file=${out}`,
      "--ao-pcm-waveheader=no",
      "--audio-format=s16",
      "--audio-channels=mono",
      `--audio-samplerate=${SAMPLE_RATE}`,
      "--untimed",
      path,
    ]);

    const bytes = await readFile(out);

    return new Int16Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.length / 2));
  } finally {
    await rm(out, { force: true });
  }
}

/**
 * Two one-pole low-pass stages in a row: cheap, and steep enough to tell bass, mids and highs apart.
 */
function lowPassFactor(edge: number) {
  return Math.exp((-2 * Math.PI * edge) / SAMPLE_RATE);
}

function hex(value: number) {
  return Math.round(Math.min(255, Math.max(0, value)))
    .toString(16)
    .padStart(2, "0");
}

export function analyze(samples: Int16Array): Waveform {
  const bassFactor = lowPassFactor(BASS_EDGE);
  const highFactor = lowPassFactor(HIGH_EDGE);
  const rawPeaks: number[] = [];
  const colors: string[] = [];
  let loudest = 0;
  let bassStage = 0;
  let belowBass = 0;
  let highStage = 0;
  let belowHigh = 0;

  for (let slice = 0; slice < SLICES; slice++) {
    const start = Math.floor((slice * samples.length) / SLICES);
    const end = Math.floor(((slice + 1) * samples.length) / SLICES);
    let peak = 0;
    let bass = 0;
    let mids = 0;
    let highs = 0;

    for (let index = start; index < end; index++) {
      const sample = (samples[index] ?? 0) / 32768;

      bassStage = (1 - bassFactor) * sample + bassFactor * bassStage;
      belowBass = (1 - bassFactor) * bassStage + bassFactor * belowBass;
      highStage = (1 - highFactor) * sample + highFactor * highStage;
      belowHigh = (1 - highFactor) * highStage + highFactor * belowHigh;

      peak = Math.max(peak, Math.abs(sample));
      bass += belowBass * belowBass;
      mids += (belowHigh - belowBass) * (belowHigh - belowBass);
      highs += (sample - belowHigh) * (sample - belowHigh);
    }

    /**
     * The strongest band gets the full channel, so the hue shows the mix of bands
     * and the bar height shows the loudness.
     */
    const strongest = Math.max(bass, mids, highs) || 1;
    const scale = (energy: number) => 255 * Math.sqrt(energy / strongest);

    rawPeaks.push(peak);
    loudest = Math.max(loudest, peak);
    colors.push(`#${hex(scale(bass))}${hex(scale(mids))}${hex(scale(highs))}`);
  }

  return {
    peaks: rawPeaks.map((peak) => Math.round((255 * peak) / (loudest || 1))),
    colors,
  };
}

const inFlight = new Map<string, Promise<Waveform>>();

/**
 * Waveforms are saved next to the library state, keyed by the file's size and time,
 * so a changed file gets a new one.
 */
export function waveformOf(track: Track, cacheDirectory: string): Promise<Waveform> {
  const key = `${track.id}-${track.size}-${Math.round(track.mtimeMs)}`;
  const file = join(cacheDirectory, `${key}.json`);
  const pending = inFlight.get(key);

  if (pending) return pending;

  const work = (async () => {
    try {
      return JSON.parse(await readFile(file, "utf8")) as Waveform;
    } catch {
      const waveform = analyze(await decode(track.path));

      await mkdir(cacheDirectory, { recursive: true });
      await writeFile(file, JSON.stringify(waveform));

      return waveform;
    }
  })().finally(() => inFlight.delete(key));

  inFlight.set(key, work);

  return work;
}
