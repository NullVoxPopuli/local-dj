import { SkipCache } from "@warp-drive/core/types/request";

import type { RequestInfo } from "@warp-drive/core/types/request";
import type { LiveEntry, LiveEntryStatus, Track } from "#app/data/schemas.ts";

/**
 * The page reads the Live list only from the event stream of the server (see the `decks` service),
 * so a response that comes after a newer event does not show an older list.
 * These responses skip the cache.
 */
const cacheOptions = { [SkipCache]: true as const };

export function addToLive(track: Track): RequestInfo {
  return {
    url: "/api/live-entries",
    method: "POST",
    cacheOptions,
    body: JSON.stringify({
      data: {
        type: "live-entry",
        relationships: { track: { data: { type: "track", id: track.id } } },
      },
    }),
  };
}

function patchEntry(
  entry: LiveEntry,
  attributes: { position?: number; status?: LiveEntryStatus },
): RequestInfo {
  return {
    url: `/api/live-entries/${entry.id}`,
    method: "PATCH",
    cacheOptions,
    body: JSON.stringify({ data: { type: "live-entry", id: entry.id, attributes } }),
  };
}

export function moveLiveEntry(entry: LiveEntry, position: number) {
  return patchEntry(entry, { position });
}

/**
 * The server marks the song that played before as played,
 * and moves this one up to play right after it.
 */
export function playLiveEntry(entry: LiveEntry) {
  return patchEntry(entry, { status: "playing" });
}

export function removeLiveEntry(entry: LiveEntry): RequestInfo {
  return { url: `/api/live-entries/${entry.id}`, method: "DELETE", cacheOptions };
}

/**
 * Removes every song from Live except the one that is playing.
 */
export function clearLiveEntries(): RequestInfo {
  return { url: "/api/live-entries", method: "DELETE", cacheOptions };
}
