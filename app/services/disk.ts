import { tracked } from "@glimmer/tracking";
import Service, { service } from "@ember/service";

import { getPromiseState } from "reactiveweb/get-promise-state";

import { showOnDisk } from "#app/builders/tracks.ts";

import type Store from "./store.ts";
import type { Track } from "#app/data/schemas.ts";

/**
 * Shows song files in the file manager of the server. Preview shows when that fails.
 */
export default class DiskService extends Service {
  @service declare store: Store;

  @tracked request: Promise<unknown> | undefined;

  get state() {
    return this.request ? getPromiseState(this.request) : undefined;
  }

  show = (track: Track) => {
    this.request = this.store.request(showOnDisk(track));
  };

  dismiss = () => (this.request = undefined);
}
