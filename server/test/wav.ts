import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

interface Tags {
  title?: string;
  artist?: string;
  album?: string;
  bpm?: number;
  year?: number;
  comment?: string;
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

/**
 * An ID3v2.3 tag, which WAV files carry in an "id3 " chunk.
 * RIFF INFO has no BPM field, so BPM, year and comment go here.
 */
function id3(frames: Record<string, string>) {
  const body = Buffer.concat(
    Object.entries(frames).map(([id, text]) => {
      /**
       * A comment has a language and an empty description before its text.
       */
      const prefix = id === "COMM" ? Buffer.from("\0eng\0", "latin1") : Buffer.from([0]);
      const content = Buffer.concat([prefix, Buffer.from(text, "latin1")]);
      const header = Buffer.alloc(10);

      header.write(id, 0, "ascii");
      header.writeUInt32BE(content.length, 4);

      return Buffer.concat([header, content]);
    }),
  );
  const header = Buffer.alloc(10);
  const size = body.length;

  header.write("ID3", 0, "ascii");
  header.writeUInt8(3, 3);

  /**
   * The tag size is "synchsafe": 7 bits in each byte.
   */
  header.writeUInt8((size >> 21) & 0x7f, 6);
  header.writeUInt8((size >> 14) & 0x7f, 7);
  header.writeUInt8((size >> 7) & 0x7f, 8);
  header.writeUInt8(size & 0x7f, 9);

  return Buffer.concat([header, body]);
}

function infoText(value: string) {
  return Buffer.from(`${value}\0`, "utf8");
}

/**
 * A short 8-bit mono sine tone, with title, artist and album in a RIFF INFO list,
 * so tests have real audio files with real tags.
 */
export async function writeWav(
  path: string,
  tags: Tags,
  seconds = 1,
  frequency = 440,
  sampleRate = 8000,
) {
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

  const id3Frames: Record<string, string> = {};

  if (tags.bpm) id3Frames.TBPM = String(tags.bpm);
  if (tags.year) id3Frames.TYER = String(tags.year);
  if (tags.comment) id3Frames.COMM = tags.comment;

  const chunks = [
    Buffer.from("WAVE", "ascii"),
    chunk("fmt ", format),
    chunk("data", samples),
    chunk("LIST", Buffer.concat(info)),
  ];

  if (Object.keys(id3Frames).length) chunks.push(chunk("id3 ", id3(id3Frames)));

  const body = Buffer.concat(chunks);

  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, chunk("RIFF", body));
}
