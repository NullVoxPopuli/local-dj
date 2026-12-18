import Component from "@glimmer/component";
import { service } from "@ember/service";

import { formatTime } from "#app/utils/time.ts";

import type { Deck } from "#app/data/schemas.ts";
import type DecksService from "#app/services/decks.ts";

interface Signature {
  Element: HTMLDivElement;
  Args: { deck: Deck; label: string };
}

export class SeekBar extends Component<Signature> {
  @service declare decks: DecksService;

  get remaining() {
    return `-${formatTime(this.args.deck.duration - this.args.deck.position)}`;
  }

  /**
   * Seeks when the thumb is let go, not on every step of a drag,
   * so mpv gets one seek per move.
   */
  seek = (event: Event) => {
    void this.decks.seek(this.args.deck, Number((event.target as HTMLInputElement).value));
  };

  <template>
    <div class="seek-bar" ...attributes>
      <span class="time" data-test-elapsed>{{formatTime @deck.position}}</span>
      <input
        type="range"
        aria-label={{@label}}
        aria-valuetext="{{formatTime @deck.position}} of {{formatTime @deck.duration}}"
        min="0"
        max={{@deck.duration}}
        step="any"
        value={{@deck.position}}
        disabled={{if @deck.track false true}}
        {{on "change" this.seek}}
      />
      <span class="time" data-test-remaining>{{this.remaining}}</span>
    </div>

    <style scoped>
      .seek-bar {
        display: grid;
        grid-template-columns: auto 1fr auto;
        align-items: center;
        gap: var(--gap-2);
      }

      input {
        inline-size: 100%;
        accent-color: var(--color-primary);
      }

      .time {
        font-variant-numeric: tabular-nums;
        /**
         * A player can set this to grow the times with its own size.
         */
        font-size: var(--seek-time-size, 0.875rem);
        min-inline-size: 3.5em;
      }

      .time:last-child {
        text-align: end;
      }
    </style>
  </template>
}
