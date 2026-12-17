import { createReadStream, existsSync } from "node:fs";
import { stat } from "node:fs/promises";
import { extname, join } from "node:path";
import { Readable } from "node:stream";

import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";

import { type Folder, type Library, LibraryError, type LiveEntry, type Track } from "./library.ts";

const JSON_API = "application/vnd.api+json";

const AUDIO_TYPES: Record<string, string> = {
  ".aac": "audio/aac",
  ".aif": "audio/aiff",
  ".aiff": "audio/aiff",
  ".flac": "audio/flac",
  ".m4a": "audio/mp4",
  ".mp3": "audio/mpeg",
  ".oga": "audio/ogg",
  ".ogg": "audio/ogg",
  ".opus": "audio/ogg",
  ".wav": "audio/wav",
  ".webm": "audio/webm",
};

function folderResource(library: Library, folder: Folder) {
  return {
    type: "library-folder",
    id: folder.id,
    attributes: {
      path: folder.path,
      trackCount: library.trackCount(folder.id),
      scannedAt: folder.scannedAt,
    },
  };
}

function trackResource(track: Track) {
  return {
    type: "track",
    id: track.id,
    attributes: {
      title: track.title,
      artist: track.artist,
      album: track.album,
      duration: track.duration,
      hasArt: track.hasArt,
    },
  };
}

function entryResource(library: Library, entry: LiveEntry) {
  return {
    type: "live-entry",
    id: entry.id,
    attributes: {
      position: library.live.indexOf(entry),
      status: entry.status,
    },
    relationships: {
      track: { data: { type: "track", id: entry.trackId } },
    },
  };
}

function entryDocument(library: Library, entry: LiveEntry) {
  return {
    data: entryResource(library, entry),
    included: [trackResource(library.track(entry.trackId))],
  };
}

interface ResourceBody {
  data?: {
    attributes?: Record<string, unknown>;
    relationships?: Record<string, { data?: { id?: string } }>;
  };
}

async function body(request: Request) {
  try {
    return ((await request.json()) as ResourceBody).data ?? {};
  } catch {
    throw new LibraryError(422, "The request body must be a JSON:API document.");
  }
}

/**
 * Serves a file with Range support, so the audio element can seek without downloading the whole file.
 */
async function sendFile(request: Request, path: string, type: string) {
  const { size } = await stat(path);
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") ?? "");
  let start = 0;
  let end = size - 1;

  if (range && (range[1] || range[2])) {
    start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;

    if (start > end) {
      return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    }
  }

  const headers = new Headers({
    "Accept-Ranges": "bytes",
    "Content-Length": String(end - start + 1),
    "Content-Type": type,
  });

  if (range) headers.set("Content-Range", `bytes ${start}-${end}/${size}`);

  const stream = Readable.toWeb(createReadStream(path, { start, end })) as ReadableStream;

  return new Response(stream, { status: range ? 206 : 200, headers });
}

export function createApp(library: Library, options: { distDirectory?: string } = {}) {
  const app = new Hono();
  const api = new Hono();

  api.onError((error, c) => {
    const status = error instanceof LibraryError ? error.status : 500;

    if (status === 500) console.error(error);

    return c.json({ errors: [{ status: String(status), detail: error.message }] }, status, {
      "Content-Type": JSON_API,
    });
  });

  api.get("/library-folders", (c) =>
    c.json({ data: library.folders.map((folder) => folderResource(library, folder)) }, 200, {
      "Content-Type": JSON_API,
    }),
  );

  api.post("/library-folders", async (c) => {
    const path = (await body(c.req.raw)).attributes?.path;

    if (typeof path !== "string" || !path.trim()) {
      throw new LibraryError(422, "A library folder needs a path.");
    }

    const folder = await library.addFolder(path);

    return c.json({ data: folderResource(library, folder) }, 201, { "Content-Type": JSON_API });
  });

  api.post("/library-folders/:id/scan", async (c) => {
    const folder = await library.scan(c.req.param("id"));

    return c.json({ data: folderResource(library, folder) }, 200, { "Content-Type": JSON_API });
  });

  api.delete("/library-folders/:id", async (c) => {
    await library.removeFolder(c.req.param("id"));

    return c.body(null, 204);
  });

  api.get("/tracks", (c) => {
    const result = library.queryTracks({
      q: c.req.query("q"),
      sort: c.req.query("sort"),
      page: Number(c.req.query("page") ?? 1),
    });

    return c.json(
      {
        data: result.tracks.map(trackResource),
        meta: { total: result.total, totalPages: result.totalPages, page: result.page },
      },
      200,
      { "Content-Type": JSON_API },
    );
  });

  api.get("/tracks/:id/audio", (c) => {
    const track = library.track(c.req.param("id"));

    return sendFile(
      c.req.raw,
      track.path,
      AUDIO_TYPES[extname(track.path).toLowerCase()] ?? "application/octet-stream",
    );
  });

  api.get("/tracks/:id/art", async (c) => {
    const picture = await library.artOf(c.req.param("id"));

    if (!picture) throw new LibraryError(404, "This track has no album art.");

    return new Response(new Uint8Array(picture.data), {
      headers: { "Content-Type": picture.format, "Cache-Control": "max-age=3600" },
    });
  });

  api.get("/live-entries", (c) => {
    const trackIds = new Set(library.live.map((entry) => entry.trackId));

    return c.json(
      {
        data: library.live.map((entry) => entryResource(library, entry)),
        included: Array.from(trackIds, (id) => trackResource(library.track(id))),
      },
      200,
      { "Content-Type": JSON_API },
    );
  });

  api.post("/live-entries", async (c) => {
    const data = await body(c.req.raw);
    const trackId = data.relationships?.track?.data?.id;
    const position = data.attributes?.position;

    if (typeof trackId !== "string") {
      throw new LibraryError(422, "A Live entry needs a track.");
    }

    const entry = await library.addEntry(
      trackId,
      typeof position === "number" ? position : undefined,
    );

    return c.json(entryDocument(library, entry), 201, { "Content-Type": JSON_API });
  });

  api.patch("/live-entries/:id", async (c) => {
    const attributes = (await body(c.req.raw)).attributes ?? {};
    const id = c.req.param("id");

    if ("status" in attributes) {
      await library.setStatus(id, attributes.status);
    }

    if ("position" in attributes) {
      await library.moveEntry(id, Number(attributes.position));
    }

    return c.json(entryDocument(library, library.entry(id)), 200, { "Content-Type": JSON_API });
  });

  api.delete("/live-entries/:id", async (c) => {
    await library.removeEntry(c.req.param("id"));

    return c.body(null, 204);
  });

  app.route("/api", api);

  const dist = options.distDirectory;

  if (dist && existsSync(join(dist, "index.html"))) {
    app.use("/*", serveStatic({ root: dist }));
    app.get("*", serveStatic({ path: join(dist, "index.html") }));
  }

  return app;
}
