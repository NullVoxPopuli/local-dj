import { cacheKeyFor } from "@warp-drive/core";
import { withReactiveResponse, withResponseType } from "@warp-drive/core/request";
import { SkipCache } from "@warp-drive/core/types/request";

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
 * Opens the file dialog of the computer that runs the server.
 * The response comes when the user picks a file or closes the dialog.
 */
export function openPlaylistDialog() {
  return withResponseType<{ meta: { path: string | null } }>({
    url: "/api/playlist-dialog",
    method: "POST",
    cacheOptions: { [SkipCache]: true },
  });
}

/**
 * A file on the server, which local-dj reads again each time and forgets when it is gone.
 */
export function addPlaylistFile(path: string) {
  return withReactiveResponse<Playlist>({
    url: "/api/playlists",
    method: "POST",
    op: "createRecord",
    cacheOptions: { types },
    body: JSON.stringify({ data: { type: "playlist", attributes: { path } } }),
  });
}

export function setPlaylistOpen(playlist: Playlist, open: boolean) {
  return withReactiveResponse<Playlist>({
    url: `/api/playlists/${playlist.id}`,
    method: "PATCH",
    op: "updateRecord",
    records: [cacheKeyFor(playlist)],
    cacheOptions: { types },
    body: JSON.stringify({ data: { type: "playlist", id: playlist.id, attributes: { open } } }),
  });
}

/**
 * The text of a file from this device. The server matches its entries to songs in the library.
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
