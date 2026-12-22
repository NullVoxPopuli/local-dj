import Component from "@glimmer/component";
import { tracked } from "@glimmer/tracking";
import { service } from "@ember/service";

import { Button } from "nvp.ui/button";
import { Dialog } from "nvp.ui/dialog";
import { getPromiseState } from "reactiveweb/get-promise-state";

import { messageOf } from "#app/utils/request-error.ts";

import type DecksService from "#app/services/decks.ts";

const NAMES = { preview: "Preview", live: "Live" };

/**
 * Opens when the mpv of a deck stops by itself, and closes when every deck plays again.
 */
export class PlayerStopped extends Component {
  @service declare decks: DecksService;

  @tracked restarting: Promise<unknown> | undefined;

  get isOpen() {
    return this.decks.crashed.length > 0;
  }

  get names() {
    return this.decks.crashed.map((deck) => NAMES[deck.id]).join(" and ");
  }

  get state() {
    return this.restarting ? getPromiseState(this.restarting) : undefined;
  }

  get error() {
    return this.state?.error ? messageOf(this.state.error, "Could not restart.") : undefined;
  }

  restart = () => (this.restarting = this.decks.restartCrashed());

  <template>
    <Dialog @open={{this.isOpen}} as |d|>
      <d.Dialog @title="Player stopped" data-test-player-stopped>
        <:default>
          <p>The
            {{this.names}}
            player stopped. It plays again from where it was after a restart.</p>

          {{#if this.error}}
            <p class="error" role="alert">{{this.error}}</p>
          {{/if}}
        </:default>
        <:footer>
          <Button
            @onClick={{this.restart}}
            disabled={{this.state.isLoading}}
            data-test-restart-player
          >Restart</Button>
        </:footer>
      </d.Dialog>
    </Dialog>

    <style scoped>
      .error {
        color: var(--color-danger-text);
      }
    </style>
  </template>
}
