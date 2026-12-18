import Component from "@glimmer/component";
import { service } from "@ember/service";

import { formatTime } from "#app/utils/time.ts";

import type DecksService from "#app/services/decks.ts";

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
