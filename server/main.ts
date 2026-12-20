import { join } from "node:path";
import { parseArgs } from "node:util";

import { DEFAULT_DATA_DIRECTORY, DEFAULT_PORT, startServer } from "./start.ts";

const { values } = parseArgs({
  options: {
    port: { type: "string", default: process.env.PORT ?? String(DEFAULT_PORT) },
    data: { type: "string", default: DEFAULT_DATA_DIRECTORY },
  },
});

const server = await startServer({
  port: Number(values.port),
  data: values.data,
  distDirectory: join(import.meta.dirname, "..", "dist"),
});

process.on("exit", () => server.close());

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => process.exit(0));
}
