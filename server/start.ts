import { homedir } from "node:os";
import { join } from "node:path";

import { serve } from "@hono/node-server";

import { createApp } from "./api.ts";
import { Decks } from "./decks.ts";
import { Library } from "./library.ts";

export const DEFAULT_PORT = 4300;

export const DEFAULT_DATA_DIRECTORY =
  process.env.LOCAL_DJ_DATA ??
  join(process.env.XDG_DATA_HOME ?? join(homedir(), ".local", "share"), "local-dj");

export interface ServerOptions {
  port: number;
  data: string;
  /**
   * The built web page. Without it, the server answers only `/api`.
   */
  distDirectory: string;
}

/**
 * Starts the API server, the two decks, and the web page.
 * `pnpm serve` and the desktop app both start local-dj with this.
 */
export async function startServer(options: ServerOptions) {
  const library = await Library.open(options.data);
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

  const app = createApp(library, decks, { distDirectory: options.distDirectory });

  try {
    const port = await listen(app.fetch, options.port);

    console.info(`local-dj is listening on http://localhost:${port} (data in ${options.data})`);

    return {
      port,
      /**
       * The mpv processes must not outlive the server, or they keep playing.
       */
      close: () => decks.close(),
    };
  } catch (error) {
    decks.close();
    throw error;
  }
}

function listen(fetch: Parameters<typeof serve>[0]["fetch"], port: number) {
  return new Promise<number>((resolve, reject) => {
    const server = serve({ fetch, port }, (info) => resolve(info.port));

    server.once("error", reject);
  });
}
