import Component from "@glimmer/component";
import { tracked } from "@glimmer/tracking";
import { uniqueId } from "@ember/helper";
import { service } from "@ember/service";

import { Request } from "@warp-drive/ember";
import { getPromiseState } from "reactiveweb/get-promise-state";

import { queryOutputs } from "#app/builders/decks.ts";
import { messageOf } from "#app/utils/request-error.ts";
import SpeakerIcon from "~icons/material-symbols/speaker-outline";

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
 * Picks the audio device on the server that one deck plays to.
 */
export class OutputPicker extends Component<Signature> {
  @service declare decks: DecksService;

  @tracked change: Promise<unknown> | undefined;

  get error() {
    const error: unknown = this.change ? getPromiseState(this.change).error : undefined;

    return error ? messageOf(error, "Could not use this device.") : undefined;
  }

  pick = (event: Event) => {
    this.change = this.decks.setOutput(this.args.deck, (event.target as HTMLSelectElement).value);
  };

  <template>
    {{#let (uniqueId) as |id|}}
      <div class="output-picker" ...attributes>
        <label for={{id}}>
          <SpeakerIcon aria-hidden="true" />
          {{@label}}
        </label>

        <Request @query={{(queryOutputs)}}>
          <:loading>
            <select id={{id}} disabled><option>Loading devices…</option></select>
          </:loading>
          <:content as |result|>
            <select id={{id}} {{on "change" this.pick}}>
              {{#each result.data as |output|}}
                <option value={{output.id}} selected={{eq @deck.outputId output.id}}>
                  {{output.description}}
                </option>
              {{/each}}
            </select>
          </:content>
          <:error as |error|>
            <span role="alert">Could not list the devices: {{error.message}}</span>
          </:error>
        </Request>

        {{#if this.error}}
          <p class="error" role="alert">{{this.error}}</p>
        {{/if}}
      </div>
    {{/let}}

    <style scoped>
      .output-picker {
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

      select {
        flex: 1 1 12rem;
        min-inline-size: 0;
        max-inline-size: 100%;
        padding: var(--padding-1) var(--padding-2);
        border-radius: var(--radius);
      }

      .error {
        flex-basis: 100%;
        margin: 0;
        color: var(--color-danger-text);
      }
    </style>
  </template>
}
