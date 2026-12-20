import Component from "@glimmer/component";
import { service } from "@ember/service";

import { Volume } from "./volume.gts";

import type DecksService from "#app/services/decks.ts";

/**
 * The Preview and Live volumes, side by side in a tile that is taller than it is wide,
 * and one above the other in a tile that is wider.
 */
export class Volumes extends Component<{ Element: HTMLDivElement }> {
  @service declare decks: DecksService;

  <template>
    <div class="volumes" ...attributes>
      <div class="sliders">
        <Volume @deck={{this.decks.preview}} @label="Preview" />
        <Volume @deck={{this.decks.live}} @label="Live" />
      </div>
    </div>

    <style scoped>
      .volumes {
        container: volumes / size;
        block-size: 100%;
        min-block-size: 6rem;
      }

      .sliders {
        display: flex;
        flex-direction: column;
        justify-content: center;
        gap: var(--gap-3);
        block-size: 100%;
        padding: var(--gap-2);
        box-sizing: border-box;
      }

      @container volumes (orientation: portrait) {
        .sliders {
          flex-direction: row;
          justify-content: space-evenly;
        }
      }
    </style>
  </template>
}
