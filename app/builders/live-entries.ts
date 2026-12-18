import { cacheKeyFor } from "@warp-drive/core";
import { withReactiveResponse } from "@warp-drive/core/request";

import type { RequestInfo } from "@warp-drive/core/types/request";
import type { LiveEntry, LiveEntryStatus, Track } from "#app/data/schemas.ts";

/**
 * Every change to one entry can move the others, so each change names the type
 * and the store refreshes the whole list.
 */
const types = ["live-entry"];

export function queryLiveEntries() {
  return withReactiveResponse<LiveEntry[]>({
    url: "/api/live-entries",
    method: "GET",
    op: "query",
    cacheOptions: { types },
  });
}

export function addToLive(track: Track) {
  return withReactiveResponse<LiveEntry>({
    url: "/api/live-entries",
    method: "POST",
    op: "createRecord",
    cacheOptions: { types },
    body: JSON.stringify({
      data: {
        type: "live-entry",
        relationships: { track: { data: { type: "track", id: track.id } } },
      },
    }),
  });
}

function patchEntry(entry: LiveEntry, attributes: { position?: number; status?: LiveEntryStatus }) {
  return withReactiveResponse<LiveEntry>({
    url: `/api/live-entries/${entry.id}`,
    method: "PATCH",
    op: "updateRecord",
    records: [cacheKeyFor(entry)],
    cacheOptions: { types },
    body: JSON.stringify({ data: { type: "live-entry", id: entry.id, attributes } }),
  });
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

export function finishLiveEntry(entry: LiveEntry) {
  return patchEntry(entry, { status: "played" });
}

export function removeLiveEntry(entry: LiveEntry): RequestInfo {
  return {
    url: `/api/live-entries/${entry.id}`,
    method: "DELETE",
    op: "deleteRecord",
    records: [cacheKeyFor(entry)],
    cacheOptions: { types },
  };
}

/**
 * Removes every song from Live except the one that is playing.
 */
export function clearLiveEntries() {
  return withReactiveResponse<LiveEntry[]>({
    url: "/api/live-entries",
    method: "DELETE",
    op: "deleteRecord",
    cacheOptions: { types },
  });
}
