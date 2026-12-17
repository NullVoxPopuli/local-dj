import { homedir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";

import { serve } from "@hono/node-server";

import { createApp } from "./api.ts";
import { Decks } from "./decks.ts";
import { Library } from "./library.ts";

const { values } = parseArgs({
  options: {
    port: { type: "string", default: process.env.PORT ?? "4300" },
    data: {
      type: "string",
      default:
        process.env.LOCAL_DJ_DATA ??
        join(process.env.XDG_DATA_HOME ?? join(homedir(), ".local", "share"), "local-dj"),
    },
  },
});

const library = await Library.open(values.data);
const decks = await Decks.start(library);

/**
 * Reads the tags again for songs from an older scan, in the background,
 * so the app is usable at once and new columns fill in.
 */
for (const folder of library.outdatedFolders) {
  library
    .scan(folder.id)
    .catch((error: unknown) => console.error(`Could not scan ${folder.path}.`, error));
}

const app = createApp(library, decks, {
  distDirectory: join(import.meta.dirname, "..", "dist"),
});

serve({ fetch: app.fetch, port: Number(values.port) }, (info) => {
  console.info(`local-dj is listening on http://localhost:${info.port} (data in ${values.data})`);
});

/**
 * The mpv processes must not outlive the server, or they keep playing.
 */
process.on("exit", () => decks.close());

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => process.exit(0));
}
