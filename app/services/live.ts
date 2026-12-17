import { tracked } from "@glimmer/tracking";
import Service, { service } from "@ember/service";

import { Player } from "#app/audio/player.ts";
import { finishLiveEntry, playLiveEntry, queryLiveEntries } from "#app/builders/live-entries.ts";

import type Store from "./store.ts";
import type { LiveEntry } from "#app/data/schemas.ts";

/**
 * Plays the Live list to the room, one song after the other.
 * The server keeps the list and which song is playing, so a reload does not lose the set.
 */
export default class LiveService extends Service {
  @service declare store: Store;

  player = new Player("local-dj/live-output", () => void this.next());

  @tracked entry: LiveEntry | undefined;

  async #entries() {
    const { content } = await this.store.request(queryLiveEntries());

    return content.data;
  }

  /**
   * After a reload, Now Playing shows the song that was playing, paused at its start.
   */
  async restore() {
    const playing = (await this.#entries()).find((entry) => entry.status === "playing");

    if (playing) {
      this.entry = playing;
      this.player.load(playing.track);
    }
  }

  start = async (entry: LiveEntry) => {
    await this.store.request(playLiveEntry(entry));
    this.entry = entry;
    this.player.load(entry.track);
    await this.player.play();
  };

  next = async () => {
    const upNext = (await this.#entries()).find((entry) => entry.status === "queued");

    if (upNext) {
      await this.start(upNext);

      return;
    }

    if (this.entry) {
      await this.store.request(finishLiveEntry(this.entry));
    }

    this.entry = undefined;
    this.player.stop();
  };

  toggle = async () => {
    if (!this.player.track) {
      await this.next();
    } else if (this.player.paused) {
      await this.player.play();
    } else {
      this.player.pause();
    }
  };

  willDestroy() {
    this.player.stop();
  }
}

declare module "@ember/service" {
  interface Registry {
    live: LiveService;
  }
}
