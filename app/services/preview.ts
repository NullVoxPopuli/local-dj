import Service from "@ember/service";

import { Player } from "#app/audio/player.ts";

import type { Track } from "#app/data/schemas.ts";

/**
 * Plays songs to the DJ only, for example on headphones, while Live plays to the room.
 */
export default class PreviewService extends Service {
  player = new Player("local-dj/preview-output");

  isPlaying = (track: Track) => this.player.track?.id === track.id && !this.player.paused;

  toggle = async (track: Track) => {
    if (this.player.track?.id !== track.id) {
      this.player.load(track);
    } else if (!this.player.paused) {
      this.player.pause();

      return;
    }

    await this.player.play();
  };

  willDestroy() {
    this.player.stop();
  }
}

declare module "@ember/service" {
  interface Registry {
    preview: PreviewService;
  }
}
