import Component from "@glimmer/component";
import { service } from "@ember/service";

import type { Track } from "#app/data/schemas.ts";
import type DecksService from "#app/services/decks.ts";

/**
 * A song's title. The song in the Preview player stays highlighted, also while it is paused.
 */
export class PreviewTitle extends Component<{ Element: HTMLSpanElement; Args: { track: Track } }> {
  @service declare decks: DecksService;

  get isLoaded() {
    return this.decks.preview.track?.id === this.args.track.id;
  }

  <template>
    <span class="title" data-state={{if this.isLoaded "loaded"}} ...attributes>
      {{@track.title}}
    </span>

    <style scoped>
      .title {
        display: block;
        min-inline-size: 0;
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
