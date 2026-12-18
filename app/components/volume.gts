import Component from "@glimmer/component";
import { tracked } from "@glimmer/tracking";
import { uniqueId } from "@ember/helper";
import { service } from "@ember/service";

import { getPromiseState } from "reactiveweb/get-promise-state";

import { messageOf } from "#app/utils/request-error.ts";
import VolumeIcon from "~icons/material-symbols/volume-up-outline";

import type { Deck } from "#app/data/schemas.ts";
import type DecksService from "#app/services/decks.ts";

interface Signature {
  Element: HTMLDivElement;
  Args: {
    deck: Deck;
    label: string;
  };
}

/**
 * The volume of one deck on the server, from 0 to 100.
 *
 * A drag sends the volume as it moves, one request at a time, so the DJ hears the change.
 * The slider shows where the DJ moved it until the last request is done,
 * so an older value from the server does not pull the thumb back.
 */
export class Volume extends Component<Signature> {
  @service declare decks: DecksService;

  @tracked moved: number | undefined;
  @tracked change: Promise<unknown> | undefined;

  #sending = false;
  #queued: number | undefined;
  #released = true;

  get value() {
    return this.moved ?? this.args.deck.volume;
  }

  get error() {
    const error: unknown = this.change ? getPromiseState(this.change).error : undefined;

    return error ? messageOf(error, "Could not change the volume.") : undefined;
  }

  move = (event: Event) => {
    const volume = Number((event.target as HTMLInputElement).value);

    this.#released = false;
    this.moved = volume;
    this.#send(volume);
  };

  /**
   * `change` comes when the pointer lets go, and after each key press.
   */
  release = () => {
    this.#released = true;
    this.#settle();
  };

  #send(volume: number) {
    if (this.#sending) {
      this.#queued = volume;

      return;
    }

    this.#sending = true;
    this.change = this.decks.setVolume(this.args.deck, volume);

    void this.change
      .catch(() => {})
      .then(() => {
        this.#sending = false;

        const queued = this.#queued;

        this.#queued = undefined;

        if (queued === undefined) {
          this.#settle();
        } else {
          this.#send(queued);
        }
      });
  }

  #settle() {
    if (this.#released && !this.#sending) this.moved = undefined;
  }

  <template>
    {{#let (uniqueId) as |id|}}
      <div class="volume" ...attributes>
        <label for={{id}}>
          <VolumeIcon aria-hidden="true" />
          {{@label}}<span class="nvp__sr-only"> volume</span>
        </label>
        <input
          id={{id}}
          type="range"
          min="0"
          max="100"
          step="1"
          value={{this.value}}
          aria-valuetext="{{this.value}}%"
          {{on "input" this.move}}
          {{on "change" this.release}}
          data-test-volume={{@deck.id}}
        />
        <output for={{id}} aria-hidden="true">{{this.value}}%</output>

        {{#if this.error}}
          <p class="error" role="alert">{{this.error}}</p>
        {{/if}}
      </div>
    {{/let}}

    <style scoped>
      .volume {
        display: flex;
        align-items: center;
        gap: var(--gap-2);
        min-inline-size: 0;
      }

      label {
        display: inline-flex;
        align-items: center;
        gap: var(--gap-1);
        font-weight: 600;
      }

      input {
        flex: 1 1 6rem;
        min-inline-size: 0;
        accent-color: var(--color-primary);
      }

      output {
        min-inline-size: 4ch;
        text-align: end;
        font-variant-numeric: tabular-nums;
      }

      .error {
        flex-basis: 100%;
        margin: 0;
        color: var(--color-danger-text);
      }

      /**
       * In a wide tile, the sliders start at the same place, one above the other.
       */
      @container volumes (orientation: landscape) {
        label {
          min-inline-size: 6.5rem;
        }
      }

      /**
       * In a tile that is taller than it is wide, the slider stands up, with 0 at the bottom.
       */
      @container volumes (orientation: portrait) {
        .volume {
          flex-direction: column;
          block-size: 100%;
        }

        input {
          flex: 1 1 auto;
          min-block-size: 4rem;
          inline-size: auto;
          writing-mode: vertical-lr;
          direction: rtl;
        }

        output {
          text-align: center;
        }
      }
    </style>
  </template>
}
