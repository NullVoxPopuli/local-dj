import Component from "@glimmer/component";
import { service } from "@ember/service";

import { Button } from "nvp.ui/button";

import PlayIcon from "~icons/material-symbols/headphones-outline";
import PauseIcon from "~icons/material-symbols/pause";

import type { Track } from "#app/data/schemas.ts";
import type DecksService from "#app/services/decks.ts";

/**
 * Plays a song on the Preview deck, or pauses and resumes the song that is there.
 */
export class PreviewButton extends Component<{
  Element: HTMLButtonElement;
  Args: { track: Track };
}> {
  @service declare decks: DecksService;

  get label() {
    if (this.decks.isPreviewing(this.args.track)) return "Pause the preview";
    if (this.decks.preview.track?.id === this.args.track.id) return "Resume the preview";

    return "Preview";
  }

  toggle = () => this.decks.togglePreview(this.args.track);

  <template>
    <Button
      @variant="bare"
      @tooltip={{this.label}}
      @onClick={{this.toggle}}
      aria-label="{{this.label}}: {{@track.title}}"
      aria-pressed={{if (this.decks.isPreviewing @track) "true" "false"}}
      ...attributes
    >
      {{#if (this.decks.isPreviewing @track)}}
        <PauseIcon class="icon" aria-hidden="true" />
      {{else}}
        <PlayIcon class="icon" aria-hidden="true" />
      {{/if}}
    </Button>

    <style scoped>
      /**
       * Centered on the capital letters, as nvp.ui centers its own icons.
       */
      .icon {
        position: relative;
        top: calc((1em - 1cap) / 2);
        inline-size: 1.25em;
        block-size: 1.25em;
      }
    </style>
  </template>
}
