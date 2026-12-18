import Component from "@glimmer/component";
import { tracked } from "@glimmer/tracking";
import { uniqueId } from "@ember/helper";
import { service } from "@ember/service";
import { trustHTML } from "@ember/template";

import { getPromiseState } from "reactiveweb/get-promise-state";

import { messageOf } from "#app/utils/request-error.ts";
import { formatTime } from "#app/utils/time.ts";
import HourglassIcon from "~icons/material-symbols/hourglass-empty";

import type { Deck } from "#app/data/schemas.ts";
import type DecksService from "#app/services/decks.ts";

/**
 * Whole seconds, so "0:01" shows until the next song starts.
 */
export function nextSongIn(deck: Deck) {
  return `Next song in ${formatTime(Math.ceil(deck.gapLeft))}`;
}

/**
 * How much of the silence is over, as a bar that fills up.
 */
export class SilenceProgress extends Component<{
  Element: HTMLDivElement;
  Args: { deck: Deck };
}> {
  get elapsed() {
    const { gap, gapLeft } = this.args.deck;

    return Math.max(0, gap - gapLeft);
  }

  get style() {
    const { gap } = this.args.deck;

    return trustHTML(`--progress: ${gap > 0 ? (this.elapsed / gap) * 100 : 100}%`);
  }

  <template>
    <div
      class="silence-progress"
      role="progressbar"
      aria-label="Silence before the next song"
      aria-valuemin="0"
      aria-valuemax={{@deck.gap}}
      aria-valuenow={{this.elapsed}}
      aria-valuetext={{nextSongIn @deck}}
      style={{this.style}}
      data-test-silence-progress
      ...attributes
    >
      <span class="fill"></span>
    </div>

    <style scoped>
      .silence-progress {
        overflow: hidden;
        min-block-size: 0.5rem;
        border-radius: var(--radius);
        background: color-mix(in oklab, var(--color-text) 15%, transparent);
      }

      /**
       * The server sends the time left 4 times a second, and the bar slides between them.
       */
      .fill {
        display: block;
        block-size: 100%;
        inline-size: var(--progress);
        background: var(--color-primary);
        transition: inline-size 250ms linear;
      }
    </style>
  </template>
}

/**
 * Sets the silence between two Live songs, and shows the silence while it runs.
 */
export class SilenceControl extends Component<{ Element: HTMLDivElement }> {
  @service declare decks: DecksService;

  @tracked change: Promise<unknown> | undefined;

  get deck() {
    return this.decks.live;
  }

  get error() {
    const error: unknown = this.change ? getPromiseState(this.change).error : undefined;

    return error ? messageOf(error, "Could not set the silence.") : undefined;
  }

  update = (event: Event) => {
    const input = event.target as HTMLInputElement;

    if (!input.checkValidity() || input.value === "") return;

    this.change = this.decks.setGap(Number(input.value));
  };

  <template>
    {{#let (uniqueId) as |id|}}
      <div class="silence" data-state={{if this.deck.gapLeft "silent"}} ...attributes>
        <label for={{id}}>
          <HourglassIcon aria-hidden="true" />
          Silence between songs
        </label>
        <span class="seconds">
          <input
            id={{id}}
            type="number"
            min="0"
            max="300"
            step="1"
            inputmode="numeric"
            value={{this.deck.gap}}
            aria-describedby="{{id}}-unit"
            data-test-silence-gap
            {{on "change" this.update}}
          />
          <span id="{{id}}-unit">seconds</span>
        </span>

        {{#if this.deck.gapLeft}}
          <SilenceProgress class="bar" @deck={{this.deck}} />
          <span class="left" data-test-silence-left>{{nextSongIn this.deck}}</span>
        {{/if}}

        {{#if this.error}}
          <p class="error" role="alert">{{this.error}}</p>
        {{/if}}
      </div>
    {{/let}}

    <style scoped>
      .silence {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--gap-2);
      }

      label {
        display: inline-flex;
        align-items: center;
        gap: var(--gap-1);
        font-weight: 600;
      }

      .seconds {
        display: inline-flex;
        align-items: center;
        gap: var(--gap-1);
      }

      input {
        inline-size: 4.5rem;
      }

      .bar {
        flex: 1 1 8rem;
        block-size: 0.5rem;
      }

      .left {
        font-variant-numeric: tabular-nums;
      }

      .error {
        flex-basis: 100%;
        margin: 0;
        color: var(--color-danger-text);
      }
    </style>
  </template>
}
