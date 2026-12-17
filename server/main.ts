import { homedir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";

import { serve } from "@hono/node-server";

import { createApp } from "./api.ts";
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
const app = createApp(library, { distDirectory: join(import.meta.dirname, "..", "dist") });

serve({ fetch: app.fetch, port: Number(values.port) }, (info) => {
  console.info(`local-dj is listening on http://localhost:${info.port} (data in ${values.data})`);
});
