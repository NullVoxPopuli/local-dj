import Component from "@glimmer/component";
import { service } from "@ember/service";

import { Button } from "nvp.ui/button";

import OpenIcon from "~icons/material-symbols/open-in-new";

import { Volumes } from "./volumes.gts";

import type RouterService from "@ember/routing/router-service";

/**
 * The window name lets a second click bring the same display window back,
 * instead of opening one more.
 */
const DISPLAY_WINDOW = "local-dj-display";

/**
 * The controls that are not about one list: the volumes,
 * and the window for a second screen that shows what the room hears.
 */
export class Tools extends Component<{ Element: HTMLDivElement }> {
  @service declare router: RouterService;

  openDisplay = () => {
    window.open(this.router.urlFor("display"), DISPLAY_WINDOW, "popup,width=960,height=720");
  };

  <template>
    <div class="tools" ...attributes>
      <Volumes class="volumes" />

      <div class="actions">
        <Button @onClick={{this.openDisplay}} data-test-open-display>
          <:start><OpenIcon class="button-icon" aria-hidden="true" /></:start>
          <:default>Open display</:default>
        </Button>
      </div>
    </div>

    <style scoped>
      .tools {
        display: flex;
        flex-direction: column;
        gap: var(--gap-2);
        block-size: 100%;
      }

      .volumes {
        flex: 1;
        min-block-size: 0;
      }

      .actions {
        display: flex;
        flex-wrap: wrap;
        gap: var(--gap-2);
        padding-inline: var(--gap-2);
        padding-block-end: var(--gap-2);
      }
    </style>
  </template>
}
