import { tracked } from "@glimmer/tracking";
import Service from "@ember/service";

const VOLUMES_KEY = "local-dj/volumes-open";

/**
 * Storage can be blocked, for example in a private window. The tile then starts closed.
 */
function stored() {
  try {
    return localStorage.getItem(VOLUMES_KEY) === "true";
  } catch {
    return false;
  }
}

/**
 * The tiles that the DJ opens and closes. Each browser keeps its own,
 * as it keeps its own layout of the tiles.
 */
export default class TilesService extends Service {
  @tracked volumesOpen = stored();

  setVolumesOpen = (open: boolean) => {
    this.volumesOpen = open;

    try {
      localStorage.setItem(VOLUMES_KEY, String(open));
    } catch {
      /* The tile stays open or closed for this visit. */
    }
  };

  toggleVolumes = () => this.setVolumesOpen(!this.volumesOpen);
}

declare module "@ember/service" {
  interface Registry {
    tiles: TilesService;
  }
}
