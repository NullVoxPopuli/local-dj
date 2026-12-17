import Route from "@ember/routing/route";
import { service } from "@ember/service";

import { setupTabster } from "ember-primitives/tabster";

import type LiveService from "#app/services/live.ts";

export default class ApplicationRoute extends Route {
  @service declare live: LiveService;

  /**
   * The Preview list reads these from the URL, so a reload keeps the search, sort and page.
   */
  queryParams = { q: {}, sort: {}, page: {} };

  async beforeModel() {
    await setupTabster(this);
    await this.live.restore();
  }
}
