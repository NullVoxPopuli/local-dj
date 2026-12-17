import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

interface Tags {
  title?: string;
  artist?: string;
  album?: string;
}

function chunk(id: string, data: Buffer) {
  const header = Buffer.alloc(8);

  header.write(id, 0, "ascii");
  header.writeUInt32LE(data.length, 4);

  /**
   * RIFF chunks are padded to an even length.
   */
  return Buffer.concat(data.length % 2 ? [header, data, Buffer.alloc(1)] : [header, data]);
}

function infoText(value: string) {
  return Buffer.from(`${value}\0`, "utf8");
}

/**
 * A short 8-bit mono sine tone, with title, artist and album in a RIFF INFO list,
 * so tests have real audio files with real tags.
 */
export async function writeWav(path: string, tags: Tags, seconds = 1, frequency = 440) {
  const sampleRate = 8000;
  const samples = Buffer.alloc(sampleRate * seconds);

  for (let index = 0; index < samples.length; index++) {
    samples[index] =
      128 + Math.round(60 * Math.sin((2 * Math.PI * frequency * index) / sampleRate));
  }

  const format = Buffer.alloc(16);

  format.writeUInt16LE(1, 0);
  format.writeUInt16LE(1, 2);
  format.writeUInt32LE(sampleRate, 4);
  format.writeUInt32LE(sampleRate, 8);
  format.writeUInt16LE(1, 12);
  format.writeUInt16LE(8, 14);

  const info: Buffer[] = [Buffer.from("INFO", "ascii")];

  if (tags.title) info.push(chunk("INAM", infoText(tags.title)));
  if (tags.artist) info.push(chunk("IART", infoText(tags.artist)));
  if (tags.album) info.push(chunk("IPRD", infoText(tags.album)));

  const body = Buffer.concat([
    Buffer.from("WAVE", "ascii"),
    chunk("fmt ", format),
    chunk("data", samples),
    chunk("LIST", Buffer.concat(info)),
  ]);

  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, chunk("RIFF", body));
}
