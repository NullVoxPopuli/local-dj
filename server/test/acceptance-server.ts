import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { serve } from "@hono/node-server";

import { createApp } from "../api.ts";
import { Decks } from "../decks.ts";
import { Library } from "../library.ts";
import { writeWav } from "./wav.ts";

/**
 * The real server for the browser tests, with a library of three songs.
 * testem starts it before the tests, and proxies /api to it.
 */
const root = await mkdtemp(join(tmpdir(), "local-dj-acceptance-"));
const music = join(root, "music");

await writeWav(
  join(music, "alpha.wav"),
  { title: "Alpha", artist: "Zed", album: "One", bpm: 124, year: 2019, comment: "Peak time, 8A" },
  60,
);
await writeWav(
  join(music, "bravo.wav"),
  { title: "Bravo", artist: "Yan", album: "Two", bpm: 98, year: 2024 },
  90,
);
await writeWav(join(music, "charlie.wav"), { title: "Charlie", artist: "Xu", album: "Three" }, 120);

const library = await Library.open(join(root, "data"));

await library.addFolder(music);

/**
 * mpv plays in real time to no device, so tests make no sound.
 */
const decks = await Decks.start(library, { mpvArgs: ["--ao=null"] });

const app = createApp(library, decks);

/**
 * Only for the tests: stops the mpv of a deck as a crash would.
 */
app.post("/api/test/crash/:id", (c) => {
  process.kill(decks.deck(c.req.param("id")).pid ?? 0, "SIGKILL");

  return c.body(null, 204);
});

/**
 * Only for the tests: adds a folder with a file that mpv cannot play.
 * Removing the folder takes the song out of the library and of Live again.
 */
app.post("/api/test/broken-folder", async (c) => {
  const folder = join(root, "broken");

  await mkdir(folder, { recursive: true });
  await writeFile(join(folder, "broken.wav"), "this is not audio");

  const added = await library.addFolder(folder);

  return c.json({ id: added.id });
});

const server = serve({ fetch: app.fetch, port: Number(process.env.PORT ?? 7360) }, () => {
  console.info("local-dj acceptance server is ready");
});

async function stop() {
  server.close();
  decks.close();
  await rm(root, { recursive: true, force: true });
  process.exit(0);
}

process.on("SIGTERM", () => void stop());
process.on("SIGINT", () => void stop());
