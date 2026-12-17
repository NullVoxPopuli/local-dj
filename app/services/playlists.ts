import { tracked } from "@glimmer/tracking";
import Service, { service } from "@ember/service";

import {
  addPlaylistToLive,
  importPlaylist,
  queryPlaylists,
  reloadPlaylists,
  removePlaylist,
} from "#app/builders/playlists.ts";

import type Store from "./store.ts";
import type { ReactiveDataDocument } from "@warp-drive/core/reactive";
import type { Playlist } from "#app/data/schemas.ts";

/**
 * The playlists that the DJ loaded. Each one shows in its own window.
 */
export default class PlaylistsService extends Service {
  @service declare store: Store;

  @tracked document: ReactiveDataDocument<Playlist[]> | undefined;

  get all() {
    return this.document?.data ?? [];
  }

  async load() {
    this.document = (await this.store.request(queryPlaylists())).content;
  }

  async #reload() {
    this.document = (await this.store.request(reloadPlaylists())).content;
  }

  /**
   * The name of the playlist is the file name without its extension.
   */
  importFile = async (file: File) => {
    const name = file.name.replace(/\.m3u8?$/i, "");

    await this.store.request(importPlaylist(name, await file.text()));
    await this.#reload();
  };

  remove = async (playlist: Playlist) => {
    await this.store.request(removePlaylist(playlist));
    await this.#reload();
  };

  addAllToLive = (playlist: Playlist) => this.store.request(addPlaylistToLive(playlist));
}

declare module "@ember/service" {
  interface Registry {
    playlists: PlaylistsService;
  }
}
