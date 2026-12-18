import Component from "@glimmer/component";
import { service } from "@ember/service";

import { Button } from "nvp.ui/button";

import { formatTime } from "#app/utils/time.ts";
import TuneIcon from "~icons/material-symbols/tune";

import { Volume } from "./volume.gts";

import type DecksService from "#app/services/decks.ts";
import type TilesService from "#app/services/tiles.ts";

/**
 * The time left in the Live song, counted down from the server's position.
 */
export class RemainingTime extends Component<{ Element: HTMLSpanElement }> {
  @service declare decks: DecksService;

  get remaining() {
    const { live } = this.decks;

    return live.track ? `-${formatTime(live.duration - live.position)}` : "–";
  }

  <template>
    <span class="remaining" ...attributes>
      <span class="label">Remaining<span class="nvp__sr-only"> in the Live song</span></span>
      <span class="time" data-test-header-remaining>{{this.remaining}}</span>
    </span>

    <style scoped>
      .remaining {
        display: inline-flex;
        align-items: baseline;
        gap: var(--gap-2);
      }

      .label {
        font-size: 0.875rem;
        color: color-mix(in oklab, var(--color-text) 80%, transparent);
      }

      @media (width < 30rem) {
        .label {
          position: absolute;
          inline-size: 1px;
          block-size: 1px;
          overflow: hidden;
          clip-path: inset(50%);
          white-space: nowrap;
        }
      }

      .time {
        font-size: 1.25rem;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
      }
    </style>
  </template>
}

/**
 * Both volumes in the header, and the button that opens them in a tile of their own.
 */
export class HeaderVolumes extends Component<{ Element: HTMLDivElement }> {
  @service declare decks: DecksService;
  @service declare tiles: TilesService;

  <template>
    <div class="header-volumes" ...attributes>
      <Volume class="slider" @deck={{this.decks.preview}} @label="Preview" />
      <Volume class="slider" @deck={{this.decks.live}} @label="Live" />
      <Button
        @variant="bare"
        @onClick={{this.tiles.toggleVolumes}}
        aria-label="Volumes tile"
        aria-pressed={{if this.tiles.volumesOpen "true" "false"}}
        title={{if this.tiles.volumesOpen "Close the Volumes tile" "Open the Volumes tile"}}
        data-test-toggle-volumes
      >
        <TuneIcon aria-hidden="true" />
      </Button>
    </div>

    <style scoped>
      .header-volumes {
        display: flex;
        align-items: center;
        gap: var(--gap-3);
      }

      .slider {
        inline-size: 13rem;
      }

      @media (width < 60rem) {
        .slider {
          display: none;
        }
      }
    </style>
  </template>
}
