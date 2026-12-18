import assert from "node:assert/strict";
import { mkdtemp, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";

import { SLICES, waveformOf } from "../waveform.ts";
import { writeWav } from "./wav.ts";

import type { Track } from "../library.ts";

let root: string;

async function toneTrack(name: string, frequency: number): Promise<Track> {
  const path = join(root, `${name}.wav`);

  /**
   * A high sample rate, so that the high tone fits.
   */
  await writeWav(path, { title: name }, 2, frequency, 22050);

  const { size, mtimeMs } = await stat(path);

  return {
    id: name,
    folderId: "test",
    path,
    title: name,
    artist: "",
    album: "",
    duration: 4,
    bpm: null,
    year: null,
    comment: "",
    hasArt: false,
    size,
    mtimeMs,
  };
}

/**
 * Which of red, green and blue is strongest in most slices.
 */
function dominant(colors: string[]) {
  const counts = { red: 0, green: 0, blue: 0 };

  for (const color of colors) {
    const [red = 0, green = 0, blue = 0] = [1, 3, 5].map((at) =>
      Number.parseInt(color.slice(at, at + 2), 16),
    );
    const strongest = Math.max(red, green, blue);

    if (strongest === red) counts.red++;
    else if (strongest === green) counts.green++;
    else counts.blue++;
  }

  return (Object.entries(counts).sort((a, b) => b[1] - a[1])[0] ?? ["none"])[0];
}

before(async () => {
  root = await mkdtemp(join(tmpdir(), "local-dj-waveform-"));
});

after(() => rm(root, { recursive: true, force: true }));

test("a song has one peak and one color per slice", async () => {
  const waveform = await waveformOf(await toneTrack("even", 440), join(root, "cache"));

  assert.equal(waveform.peaks.length, SLICES);
  assert.equal(waveform.colors.length, SLICES);
  assert.ok(waveform.peaks.every((peak) => peak >= 0 && peak <= 255));
  assert.ok(waveform.colors.every((color) => /^#[0-9a-f]{6}$/.test(color)));
});

test("bass is red, mids are green, highs are blue", async () => {
  const cache = join(root, "cache");

  assert.equal(dominant((await waveformOf(await toneTrack("bass", 80), cache)).colors), "red");
  assert.equal(dominant((await waveformOf(await toneTrack("mids", 1000), cache)).colors), "green");
  assert.equal(dominant((await waveformOf(await toneTrack("highs", 8000), cache)).colors), "blue");
});

test("a waveform is saved, and read from the cache the next time", async () => {
  const cache = join(root, "saved");
  const track = await toneTrack("saved", 440);
  const first = await waveformOf(track, cache);

  assert.equal((await readdir(cache)).length, 1);

  await rm(track.path);

  assert.deepEqual(
    await waveformOf(track, cache),
    first,
    "the file is gone, so this came from the cache",
  );
});
