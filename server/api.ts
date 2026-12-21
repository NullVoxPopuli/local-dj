import { existsSync } from "node:fs";
import { join } from "node:path";

import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { streamSSE } from "hono/streaming";

import { type DeckState, MpvStopped } from "./deck.ts";
import { NoFileManager, showInFileManager } from "./file-manager.ts";
import { chooseFolder, choosePlaylistFile, NoFolderDialog } from "./folder-dialog.ts";
import {
  type Folder,
  type FolderFilters,
  type Library,
  LibraryError,
  type LiveEntry,
  type Track,
} from "./library.ts";
import { waveformOf } from "./waveform.ts";

import type { Decks } from "./decks.ts";
import type { ResolvedPlaylist } from "./playlists.ts";

const JSON_API = "application/vnd.api+json";

/**
 * A number from the query string, or `undefined` when it is missing or not a number.
 */
function numberParam(value: string | undefined) {
  if (value === undefined || value.trim() === "") return undefined;

  const number = Number(value);

  return Number.isFinite(number) ? number : undefined;
}

function folderResource(library: Library, folder: Folder) {
  return {
    type: "library-folder",
    id: folder.id,
    attributes: {
      path: folder.path,
      trackCount: library.trackCount(folder.id),
      scannedAt: folder.scannedAt,
      include: folder.include ?? [],
      exclude: folder.exclude ?? [],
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
      bpm: track.bpm,
      year: track.year,
      comment: track.comment ?? "",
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
      error: entry.error ?? null,
    },
    relationships: {
      track: { data: { type: "track", id: entry.trackId } },
    },
  };
}

function deckDocument(library: Library, state: DeckState) {
  const track = state.trackId ? library.findTrack(state.trackId) : undefined;

  return {
    data: {
      type: "deck",
      id: state.id,
      attributes: {
        position: state.position,
        duration: state.duration,
        paused: state.paused,
        outputId: state.outputId,
        volume: state.volume,
        gap: state.gap,
        gapLeft: state.gapLeft,
        crashed: state.crashed,
      },
      relationships: {
        track: { data: track ? { type: "track", id: track.id } : null },
      },
    },
    included: track ? [trackResource(track)] : [],
  };
}

function playlistResource({ playlist, trackIds, missing }: ResolvedPlaylist) {
  return {
    type: "playlist",
    id: playlist.id,
    attributes: {
      name: playlist.name,
      path: playlist.path ?? null,
      open: playlist.open ?? false,
      missing,
    },
    relationships: {
      /**
       * Each song once: a relationship lists records, not playlist positions.
       */
      tracks: { data: Array.from(new Set(trackIds), (id) => ({ type: "track", id })) },
    },
  };
}

function playlistIncluded(library: Library, playlists: ResolvedPlaylist[]) {
  const tracks = new Map<string, Track>();

  for (const { trackIds } of playlists) {
    for (const id of trackIds) {
      const track = library.findTrack(id);

      if (track) tracks.set(id, track);
    }
  }

  return Array.from(tracks.values(), trackResource);
}

function playlistDocument(library: Library, playlist: ResolvedPlaylist) {
  return { data: playlistResource(playlist), included: playlistIncluded(library, [playlist]) };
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
    relationships?: Record<string, { data?: { id?: string } | null }>;
  };
}

function patternsFrom(value: unknown, name: string) {
  if (value === undefined) return undefined;

  if (!Array.isArray(value) || !value.every((pattern) => typeof pattern === "string")) {
    throw new LibraryError(422, `"${name}" must be a list of glob patterns.`);
  }

  return value;
}

function filtersFrom(attributes: Record<string, unknown> | undefined): FolderFilters {
  return {
    include: patternsFrom(attributes?.include, "include"),
    exclude: patternsFrom(attributes?.exclude, "exclude"),
  };
}

async function body(request: Request) {
  try {
    return ((await request.json()) as ResourceBody).data ?? {};
  } catch {
    throw new LibraryError(422, "The request body must be a JSON:API document.");
  }
}

export function createApp(
  library: Library,
  decks: Decks,
  options: { distDirectory?: string } = {},
) {
  const app = new Hono();
  const api = new Hono();

  api.onError((error, c) => {
    const status =
      error instanceof LibraryError
        ? error.status
        : error instanceof NoFolderDialog || error instanceof NoFileManager
          ? 501
          : error instanceof MpvStopped
            ? 503
            : 500;

    if (status === 500) console.error(error);

    return c.json({ errors: [{ status: String(status), detail: error.message }] }, status, {
      "Content-Type": JSON_API,
    });
  });

  /**
   * The server listens on the network for phones, with no sign-in, so any web page that
   * the DJ opens could send it requests. Browsers mark those as cross-site, and they are refused.
   * Requests without the header, from tools such as curl, are allowed.
   */
  api.use(async (c, next) => {
    const site = c.req.header("Sec-Fetch-Site");

    if (site && site !== "same-origin" && site !== "none") {
      return c.json(
        { errors: [{ status: "403", detail: "Only the local-dj page can use this server." }] },
        403,
        { "Content-Type": JSON_API },
      );
    }

    await next();
  });

  /**
   * A page waits for the Live list from the event stream to reach this version,
   * so it shows the result of a request when the request is done.
   */
  api.use(async (c, next) => {
    await next();

    if (c.req.path !== "/api/events") {
      c.res.headers.set("X-Live-Version", String(library.liveVersion));
    }
  });

  api.get("/library-folders", (c) =>
    c.json({ data: library.folders.map((folder) => folderResource(library, folder)) }, 200, {
      "Content-Type": JSON_API,
    }),
  );

  api.post("/library-folders", async (c) => {
    const { attributes } = await body(c.req.raw);
    const path = attributes?.path;

    if (typeof path !== "string" || !path.trim()) {
      throw new LibraryError(422, "A library folder needs a path.");
    }

    const folder = await library.addFolder(path, filtersFrom(attributes));

    return c.json({ data: folderResource(library, folder) }, 201, { "Content-Type": JSON_API });
  });

  let dialogOpen = false;

  /**
   * Opens a folder dialog on the computer that runs the server, and answers when the user is done.
   * `meta.path` is the chosen folder, or `null` when the user cancels.
   */
  async function showDialog(choose: () => Promise<string | null>) {
    if (dialogOpen) throw new LibraryError(409, "A file dialog is already open on the server.");

    dialogOpen = true;

    try {
      return await choose();
    } finally {
      dialogOpen = false;
    }
  }

  api.post("/folder-dialog", async (c) => {
    const path = await showDialog(chooseFolder);

    return c.json({ data: null, meta: { path } }, 200, { "Content-Type": JSON_API });
  });

  api.post("/playlist-dialog", async (c) => {
    const path = await showDialog(choosePlaylistFile);

    return c.json({ data: null, meta: { path } }, 200, { "Content-Type": JSON_API });
  });

  /**
   * The response comes after the scan with the new filters.
   */
  api.patch("/library-folders/:id", async (c) => {
    const { attributes } = await body(c.req.raw);
    const folder = await library.setFilters(c.req.param("id"), filtersFrom(attributes));

    return c.json({ data: folderResource(library, folder) }, 200, { "Content-Type": JSON_API });
  });

  api.post("/library-folders/:id/scan", async (c) => {
    const folder = await library.scan(c.req.param("id"));

    return c.json({ data: folderResource(library, folder) }, 200, { "Content-Type": JSON_API });
  });

  api.delete("/library-folders/:id", async (c) => {
    await library.removeFolder(c.req.param("id"));

    return c.body(null, 204);
  });

  /**
   * `playlist=<id>` shows only that playlist's songs, in its order unless `sort` is given.
   */
  api.get("/tracks", async (c) => {
    const playlistId = c.req.query("playlist");
    const result = library.queryTracks({
      q: c.req.query("q"),
      sort: c.req.query("sort"),
      page: Number(c.req.query("page") ?? 1),
      minBpm: numberParam(c.req.query("minBpm")),
      maxBpm: numberParam(c.req.query("maxBpm")),
      minTime: numberParam(c.req.query("minTime")),
      maxTime: numberParam(c.req.query("maxTime")),
      trackIds: playlistId ? (await library.playlist(playlistId)).trackIds : undefined,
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

  /**
   * The file manager opens on the computer that runs the server, as the file dialogs do.
   */
  api.post("/tracks/:id/show-on-disk", async (c) => {
    await showInFileManager(library.track(c.req.param("id")).path);

    return c.json({ data: null }, 200, { "Content-Type": JSON_API });
  });

  api.get("/tracks/:id/waveform", async (c) => {
    const track = library.track(c.req.param("id"));
    const waveform = await waveformOf(track, library.waveformDirectory);

    return c.json({ data: { type: "waveform", id: track.id, attributes: waveform } }, 200, {
      "Content-Type": JSON_API,
    });
  });

  api.get("/tracks/:id/art", async (c) => {
    const picture = await library.artOf(c.req.param("id"));

    if (!picture) throw new LibraryError(404, "This track has no album art.");

    return new Response(new Uint8Array(picture.data), {
      headers: { "Content-Type": picture.format, "Cache-Control": "max-age=3600" },
    });
  });

  /**
   * The Live list as an extended M3U playlist, in set order, with the songs' paths on this computer.
   */
  api.get("/live-entries/playlist.m3u8", (c) => {
    const lines = ["#EXTM3U", "#PLAYLIST:local-dj set"];

    for (const entry of library.live) {
      const track = library.findTrack(entry.trackId);

      if (!track) continue;

      const name = track.artist ? `${track.artist} - ${track.title}` : track.title;

      lines.push(`#EXTINF:${Math.round(track.duration)},${name}`, track.path);
    }

    const date = new Date().toISOString().slice(0, 10);

    return c.body(`${lines.join("\n")}\n`, 200, {
      "Content-Type": "audio/x-mpegurl; charset=utf-8",
      "Content-Disposition": `attachment; filename="local-dj-set-${date}.m3u8"`,
    });
  });

  api.get("/playlists", async (c) => {
    const playlists = await library.playlists();

    return c.json(
      { data: playlists.map(playlistResource), included: playlistIncluded(library, playlists) },
      200,
      { "Content-Type": JSON_API },
    );
  });

  /**
   * `path`: a file on this computer, which local-dj reads again each time.
   * `name` and `content`: the text of a file that a browser uploaded.
   */
  api.post("/playlists", async (c) => {
    const attributes = (await body(c.req.raw)).attributes ?? {};
    const { path, name, content } = attributes;

    if (typeof path !== "string" && typeof content !== "string") {
      throw new LibraryError(422, "A playlist needs the path of an M3U file, or its text.");
    }

    const playlist = await library.addPlaylist({
      path: typeof path === "string" ? path : undefined,
      name: typeof name === "string" ? name : undefined,
      content: typeof content === "string" ? content : undefined,
    });

    return c.json(playlistDocument(library, playlist), 201, { "Content-Type": JSON_API });
  });

  /**
   * `open` shows or hides the playlist's window. A hidden playlist stays known.
   */
  api.patch("/playlists/:id", async (c) => {
    const attributes = (await body(c.req.raw)).attributes ?? {};
    const id = c.req.param("id");

    if (typeof attributes.open === "boolean") await library.setPlaylistOpen(id, attributes.open);

    return c.json(playlistDocument(library, await library.playlist(id)), 200, {
      "Content-Type": JSON_API,
    });
  });

  api.delete("/playlists/:id", async (c) => {
    await library.removePlaylist(c.req.param("id"));

    return c.body(null, 204);
  });

  /**
   * Adds every song of the playlist to the end of the Live list, in playlist order.
   */
  api.post("/playlists/:id/live", async (c) => {
    const playlist = await library.playlist(c.req.param("id"));

    await library.addEntries(playlist.trackIds);

    return c.json(playlistDocument(library, playlist), 200, { "Content-Type": JSON_API });
  });

  function liveDocument() {
    const trackIds = new Set(library.live.map((entry) => entry.trackId));

    return {
      data: library.live.map((entry) => entryResource(library, entry)),
      included: Array.from(trackIds, (id) => trackResource(library.track(id))),
      meta: { version: library.liveVersion },
    };
  }

  api.get("/live-entries", (c) => c.json(liveDocument(), 200, { "Content-Type": JSON_API }));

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

    if (attributes.status === "playing") {
      await decks.playEntry(id);
    } else if ("status" in attributes) {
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

  /**
   * Answers with the list that is left, because a change with no record needs a document.
   */
  api.delete("/live-entries", async (c) => {
    await library.clearEntries();

    return c.json(liveDocument(), 200, { "Content-Type": JSON_API });
  });

  api.get("/outputs", async (c) => {
    const outputs = await decks.live.outputs();

    return c.json(
      {
        data: outputs.map((output) => ({
          type: "output",
          id: output.id,
          attributes: { description: output.description },
        })),
      },
      200,
      { "Content-Type": JSON_API },
    );
  });

  api.get("/decks", (c) => {
    const documents = decks.all.map((deck) => deckDocument(library, deck.state));

    return c.json(
      {
        data: documents.map((document) => document.data),
        included: documents.flatMap((document) => document.included),
      },
      200,
      { "Content-Type": JSON_API },
    );
  });

  /**
   * Changes a deck: `paused`, `position` (seconds), `outputId` and `volume` (0 to 100) attributes,
   * on Live, `gap` (seconds of silence between songs),
   * and on Preview, a `track` relationship that loads and plays that track,
   * or stops and unloads the song when it is `null`.
   */
  api.patch("/decks/:id", async (c) => {
    const data = await body(c.req.raw);
    const deck = decks.deck(c.req.param("id"));
    const attributes = data.attributes ?? {};
    const track = data.relationships?.track;
    const trackId = track?.data?.id;

    if (typeof attributes.outputId === "string") {
      await decks.setOutput(deck.state.id, attributes.outputId);
    }

    if (typeof attributes.volume === "number") {
      await decks.setVolume(deck.state.id, attributes.volume);
    }

    if (typeof attributes.gap === "number") {
      if (deck !== decks.live) {
        throw new LibraryError(422, "Only Live has silence between songs.");
      }

      await decks.setGap(attributes.gap);
    }

    if (track && track.data === null) {
      if (deck !== decks.preview) {
        throw new LibraryError(422, "Live stops when the Live list ends. Use Next to move on.");
      }

      await deck.stop();
    }

    if (trackId !== undefined) {
      if (deck !== decks.preview) {
        throw new LibraryError(422, "Live plays songs from the Live list. Add the song to Live.");
      }

      await deck.load(library.track(trackId), { paused: false });
    }

    if (typeof attributes.paused === "boolean") {
      if (deck === decks.live && !deck.state.trackId && !attributes.paused) {
        await decks.next();
      } else {
        await deck.setPaused(attributes.paused);
      }
    }

    if (typeof attributes.position === "number") {
      await deck.seek(attributes.position);
    }

    return c.json(deckDocument(library, deck.state), 200, { "Content-Type": JSON_API });
  });

  /**
   * Starts a new mpv for a deck after its mpv stopped by itself.
   */
  api.post("/decks/:id/restart", async (c) => {
    const deck = decks.deck(c.req.param("id"));

    await deck.restart();

    return c.json(deckDocument(library, deck.state), 200, { "Content-Type": JSON_API });
  });

  api.post("/decks/live/next", async (c) => {
    await decks.next();

    return c.json(deckDocument(library, decks.live.state), 200, { "Content-Type": JSON_API });
  });

  /**
   * Deck changes, and the Live list after each change, so all open pages show the same set.
   * The pages read the Live list only from here: the events come in the order of the changes,
   * and responses to requests do not.
   */
  api.get("/events", (c) =>
    streamSSE(c, async (stream) => {
      const sendDeck = (state: DeckState) =>
        void stream.writeSSE({ event: "deck", data: JSON.stringify(deckDocument(library, state)) });
      const sendLive = () =>
        void stream.writeSSE({ event: "live-entries", data: JSON.stringify(liveDocument()) });

      decks.on("deck", sendDeck);
      decks.on("live", sendLive);

      for (const deck of decks.all) sendDeck(deck.state);
      sendLive();

      await new Promise<void>((resolve) => stream.onAbort(resolve));
      decks.off("deck", sendDeck);
      decks.off("live", sendLive);
    }),
  );

  app.route("/api", api);

  const dist = options.distDirectory;

  if (dist && existsSync(join(dist, "index.html"))) {
    app.use("/*", serveStatic({ root: dist }));
    app.get("*", serveStatic({ path: join(dist, "index.html") }));
  }

  return app;
}
