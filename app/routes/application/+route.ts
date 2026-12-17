import Route from "@ember/routing/route";
import { service } from "@ember/service";

import { setupTabster } from "ember-primitives/tabster";

import type DecksService from "#app/services/decks.ts";
import type PlaylistsService from "#app/services/playlists.ts";

export default class ApplicationRoute extends Route {
  @service declare decks: DecksService;
  @service declare playlists: PlaylistsService;

  /**
   * The Preview list reads these from the URL,
   * so a reload keeps its source, search, filters, sort and page.
   */
  queryParams = {
    q: {},
    sort: {},
    page: {},
    playlist: {},
    minBpm: {},
    maxBpm: {},
    minTime: {},
    maxTime: {},
  };

  async beforeModel() {
    await setupTabster(this);
    await Promise.all([this.decks.load(), this.playlists.load()]);
  }
}
