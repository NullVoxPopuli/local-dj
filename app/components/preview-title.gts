import Component from "@glimmer/component";
import { service } from "@ember/service";

import { Button } from "nvp.ui/button";

import PlayIcon from "~icons/material-symbols/headphones-outline";
import PauseIcon from "~icons/material-symbols/pause";

import type { Track } from "#app/data/schemas.ts";
import type DecksService from "#app/services/decks.ts";

/**
 * A song's title with the button that plays it on the Preview deck.
 * The song in the Preview player stays highlighted, also while it is paused.
 */
export class PreviewTitle extends Component<{ Element: HTMLSpanElement; Args: { track: Track } }> {
  @service declare decks: DecksService;

  get isLoaded() {
    return this.decks.preview.track?.id === this.args.track.id;
  }

  get label() {
    if (this.decks.isPreviewing(this.args.track)) return "Pause the preview";
    if (this.isLoaded) return "Resume the preview";

    return "Preview";
  }

  toggle = () => this.decks.togglePreview(this.args.track);

  <template>
    <span class="title" data-state={{if this.isLoaded "loaded"}} ...attributes>
      <Button
        @variant="bare"
        @tooltip={{this.label}}
        @onClick={{this.toggle}}
        aria-label="{{this.label}}: {{@track.title}}"
        aria-pressed={{if (this.decks.isPreviewing @track) "true" "false"}}
      >
        {{#if (this.decks.isPreviewing @track)}}
          <PauseIcon aria-hidden="true" />
        {{else}}
          <PlayIcon aria-hidden="true" />
        {{/if}}
      </Button>
      <span class="text">{{@track.title}}</span>
    </span>

    <style scoped>
      .title {
        display: inline-flex;
        align-items: center;
        gap: var(--gap-2);
        min-inline-size: 0;
      }

      .text {
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .title[data-state="loaded"] {
        color: color-mix(in oklab, var(--color-primary), var(--color-text) 35%);
        font-weight: 600;
      }
    </style>
  </template>
}
