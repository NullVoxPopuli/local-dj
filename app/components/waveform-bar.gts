import Component from "@glimmer/component";
import { tracked } from "@glimmer/tracking";
import { service } from "@ember/service";
import { htmlSafe } from "@ember/template";

import { Request } from "@warp-drive/ember";

import { findWaveform } from "#app/builders/tracks.ts";
import { formatTime } from "#app/utils/time.ts";

import type { Deck, Waveform } from "#app/data/schemas.ts";
import type DecksService from "#app/services/decks.ts";

interface Signature {
  Element: HTMLDivElement;
  Args: { deck: Deck; label: string };
}

interface Bar {
  x: number;
  y: number;
  height: number;
  color: string;
}

/**
 * Bars mirror around the middle line, in a 1000 by 100 box that stretches to the element.
 */
function barsOf(waveform: Waveform): Bar[] {
  return waveform.peaks.map((peak, index) => {
    const height = Math.max(1, (peak / 255) * 100);

    return { x: index, y: 50 - height / 2, height, color: waveform.colors[index] ?? "#888888" };
  });
}

const KEY_STEPS: Record<string, number> = {
  ArrowLeft: -5,
  ArrowDown: -5,
  ArrowRight: 5,
  ArrowUp: 5,
  PageDown: -30,
  PageUp: 30,
};

/**
 * The song's color waveform as the seek bar.
 * The part that played is bright, and a click or a drag moves the song there.
 */
export class WaveformBar extends Component<Signature> {
  @service declare decks: DecksService;

  /**
   * Where a drag is now, so the playhead follows the pointer before mpv seeks.
   */
  @tracked dragging: number | undefined;

  get position() {
    return this.dragging ?? this.args.deck.position;
  }

  get percent() {
    const { duration } = this.args.deck;

    return duration > 0 ? Math.min(100, (this.position / duration) * 100) : 0;
  }

  get style() {
    return htmlSafe(`--progress: ${this.percent}%`);
  }

  get remaining() {
    return `-${formatTime(this.args.deck.duration - this.position)}`;
  }

  #positionAt(event: PointerEvent) {
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const fraction = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));

    return fraction * this.args.deck.duration;
  }

  press = (event: PointerEvent) => {
    if (!this.args.deck.track || event.button !== 0) return;

    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    this.dragging = this.#positionAt(event);
  };

  move = (event: PointerEvent) => {
    if (this.dragging === undefined) return;

    this.dragging = this.#positionAt(event);
  };

  release = (event: PointerEvent) => {
    if (this.dragging === undefined) return;

    const position = this.#positionAt(event);

    void this.decks.seek(this.args.deck, position).finally(() => (this.dragging = undefined));
  };

  key = (event: KeyboardEvent) => {
    const { deck } = this.args;

    if (!deck.track) return;

    let position: number | undefined;

    if (event.key === "Home") position = 0;
    else if (event.key === "End") position = Math.max(deck.duration - 1, 0);
    else if (event.key in KEY_STEPS) position = deck.position + (KEY_STEPS[event.key] ?? 0);

    if (position === undefined) return;

    event.preventDefault();
    void this.decks.seek(deck, Math.min(Math.max(position, 0), deck.duration));
  };

  <template>
    <div class="waveform-bar" ...attributes>
      <div class="row">
        <span class="time elapsed" data-test-elapsed>{{formatTime this.position}}</span>

        <div
          class="wave"
          role="slider"
          tabindex={{if @deck.track "0" "-1"}}
          aria-label={{@label}}
          aria-disabled={{if @deck.track "false" "true"}}
          aria-valuemin="0"
          aria-valuemax={{@deck.duration}}
          aria-valuenow={{this.position}}
          aria-valuetext="{{formatTime this.position}} of {{formatTime @deck.duration}}"
          style={{this.style}}
          data-test-waveform
          {{on "pointerdown" this.press}}
          {{on "pointermove" this.move}}
          {{on "pointerup" this.release}}
          {{on "keydown" this.key}}
        >
          {{#if @deck.track}}
            <Request @query={{findWaveform @deck.track}}>
              <:loading><span class="line"></span></:loading>
              <:content as |result|>
                {{#let (barsOf result.data) as |bars|}}
                  <svg
                    class="shape"
                    viewBox="0 0 1000 100"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                  >
                    {{#each bars as |bar|}}
                      <rect
                        x={{bar.x}}
                        y={{bar.y}}
                        width="0.8"
                        height={{bar.height}}
                        fill={{bar.color}}
                      />
                    {{/each}}
                  </svg>
                  <svg
                    class="shape played"
                    data-test-played
                    viewBox="0 0 1000 100"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                  >
                    {{#each bars as |bar|}}
                      <rect
                        x={{bar.x}}
                        y={{bar.y}}
                        width="0.8"
                        height={{bar.height}}
                        fill={{bar.color}}
                      />
                    {{/each}}
                  </svg>
                {{/let}}
              </:content>
              <:error><span class="line"></span></:error>
            </Request>
          {{else}}
            <span class="line"></span>
          {{/if}}
          <span class="playhead" aria-hidden="true"></span>
        </div>

        <span class="time remaining" data-test-remaining>{{this.remaining}}</span>
      </div>
    </div>

    <style scoped>
      /**
       * The bar fills the space its parent gives it, so a player decides the waveform's height.
       */
      .waveform-bar {
        block-size: 100%;
        min-block-size: 2.5rem;
        container-type: inline-size;
      }

      .row {
        display: grid;
        grid-template-columns: auto minmax(0, 1fr) auto;
        grid-template-areas: "elapsed wave remaining";
        align-items: center;
        gap: var(--gap-3);
        block-size: 100%;
      }

      .elapsed {
        grid-area: elapsed;
      }

      .remaining {
        grid-area: remaining;
      }

      /**
       * A narrow bar gives the waveform the full width, with the times under it.
       */
      @container (width < 40rem) {
        .row {
          grid-template-columns: auto auto;
          grid-template-rows: minmax(0, 1fr) auto;
          grid-template-areas:
            "wave wave"
            "elapsed remaining";
          justify-content: space-between;
          gap: var(--gap-1);
        }
      }

      .time {
        font-variant-numeric: tabular-nums;
        font-size: var(--seek-time-size, 0.875rem);
        min-inline-size: 3.5em;
      }

      .remaining {
        text-align: end;
      }

      .wave {
        grid-area: wave;
        position: relative;
        block-size: 100%;
        cursor: pointer;
        touch-action: none;
        border-radius: var(--radius);
      }

      .wave[aria-disabled="true"] {
        cursor: default;
      }

      .wave:focus-visible {
        outline: none;
        box-shadow: var(--ring-shadow);
      }

      .shape {
        position: absolute;
        inset: 0;
        inline-size: 100%;
        block-size: 100%;
        opacity: 0.35;
      }

      /**
       * The same bars at full strength, cut at the play position.
       */
      .played {
        opacity: 1;
        clip-path: inset(0 calc(100% - var(--progress, 0%)) 0 0);
      }

      .line {
        position: absolute;
        inset-inline: 0;
        inset-block-start: 50%;
        block-size: 2px;
        translate: 0 -50%;
        background: color-mix(in oklab, var(--color-text) 25%, transparent);
      }

      .playhead {
        position: absolute;
        inset-block: 0;
        inset-inline-start: var(--progress, 0%);
        inline-size: 2px;
        translate: -50% 0;
        background: var(--color-text);
        pointer-events: none;
      }
    </style>
  </template>
}
