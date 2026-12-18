import { tracked } from "@glimmer/tracking";
import Service, { service } from "@ember/service";

import {
  addPlaylistFile,
  addPlaylistToLive,
  importPlaylist,
  openPlaylistDialog,
  queryPlaylists,
  reloadPlaylists,
  removePlaylist,
  setPlaylistOpen,
} from "#app/builders/playlists.ts";

import type Store from "./store.ts";
import type { ReactiveDataDocument } from "@warp-drive/core/reactive";
import type { Playlist } from "#app/data/schemas.ts";

/**
 * The playlists that local-dj knows. Each one can show in its own window,
 * and each one can be the source of the Preview list.
 */
export default class PlaylistsService extends Service {
  @service declare store: Store;

  @tracked document: ReactiveDataDocument<Playlist[]> | undefined;

  get all() {
    return this.document?.data ?? [];
  }

  get open() {
    return this.all.filter((playlist) => playlist.open);
  }

  find = (id: string | undefined) =>
    id ? this.all.find((playlist) => playlist.id === id) : undefined;

  async load() {
    this.document = (await this.store.request(queryPlaylists())).content;
  }

  async #reload() {
    this.document = (await this.store.request(reloadPlaylists())).content;
  }

  /**
   * Picks a file with the dialog of the computer that runs the server.
   * Resolves to `false` when the user closes the dialog.
   */
  chooseFile = async () => {
    const { content } = await this.store.request(openPlaylistDialog());

    if (!content.meta.path) return false;

    await this.store.request(addPlaylistFile(content.meta.path));
    await this.#reload();

    return true;
  };

  /**
   * The name of the playlist is the file name without its extension.
   */
  uploadFile = async (file: File) => {
    const name = file.name.replace(/\.m3u8?$/i, "");

    await this.store.request(importPlaylist(name, await file.text()));
    await this.#reload();
  };

  setOpen = async (playlist: Playlist, open: boolean) => {
    await this.store.request(setPlaylistOpen(playlist, open));
    await this.#reload();
  };

  forget = async (playlist: Playlist) => {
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
