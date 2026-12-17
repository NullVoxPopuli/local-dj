import { cacheKeyFor } from "@warp-drive/core";
import { withReactiveResponse } from "@warp-drive/core/request";

import type { RequestInfo } from "@warp-drive/core/types/request";
import type { Playlist } from "#app/data/schemas.ts";

const types = ["playlist"];

export function queryPlaylists() {
  return withReactiveResponse<Playlist[]>({
    url: "/api/playlists",
    method: "GET",
    op: "query",
    cacheOptions: { types },
  });
}

export function reloadPlaylists() {
  return withReactiveResponse<Playlist[]>({
    url: "/api/playlists",
    method: "GET",
    op: "query",
    cacheOptions: { types, reload: true },
  });
}

/**
 * The server matches the entries of the file to songs in the library.
 */
export function importPlaylist(name: string, content: string) {
  return withReactiveResponse<Playlist>({
    url: "/api/playlists",
    method: "POST",
    op: "createRecord",
    cacheOptions: { types },
    body: JSON.stringify({ data: { type: "playlist", attributes: { name, content } } }),
  });
}

export function removePlaylist(playlist: Playlist): RequestInfo {
  return {
    url: `/api/playlists/${playlist.id}`,
    method: "DELETE",
    op: "deleteRecord",
    records: [cacheKeyFor(playlist)],
    cacheOptions: { types },
  };
}

/**
 * Adds every song of the playlist to the end of Live.
 */
export function addPlaylistToLive(playlist: Playlist) {
  return withReactiveResponse<Playlist>({
    url: `/api/playlists/${playlist.id}/live`,
    method: "POST",
    op: "updateRecord",
    records: [cacheKeyFor(playlist)],
    cacheOptions: { types: ["live-entry"] },
  });
}
