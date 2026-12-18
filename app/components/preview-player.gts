import Component from "@glimmer/component";
import { service } from "@ember/service";

import { Button } from "nvp.ui/button";

import { artURL } from "#app/builders/tracks.ts";
import ForwardIcon from "~icons/material-symbols/forward-10";
import HeadphonesIcon from "~icons/material-symbols/headphones-outline";
import PauseIcon from "~icons/material-symbols/pause";
import PlayIcon from "~icons/material-symbols/play-arrow";
import BackIcon from "~icons/material-symbols/replay-10";
import StopIcon from "~icons/material-symbols/stop";

import { SeekBar } from "./seek-bar.gts";

import type DecksService from "#app/services/decks.ts";

const NO_SONG = "Pick a song with its headphones button first";

/**
 * The song that only the DJ hears, with its own controls.
 */
export class PreviewPlayer extends Component<{ Element: HTMLElement }> {
  @service declare decks: DecksService;

  get deck() {
    return this.decks.preview;
  }

  get track() {
    return this.deck.track;
  }

  get art() {
    return this.track ? artURL(this.track) : undefined;
  }

  get byline() {
    return [this.track?.artist, this.track?.album].filter(Boolean).join(" · ");
  }

  get disabled() {
    return this.track ? undefined : NO_SONG;
  }

  toggle = () => this.decks.togglePause(this.deck);

  back = () => this.decks.skip(this.deck, -10);

  forward = () => this.decks.skip(this.deck, 10);

  <template>
    <section
      class="preview-player"
      aria-label="Preview player"
      data-state={{if this.track "loaded"}}
      data-test-preview-player
      ...attributes
    >
      <div class="art">
        {{#if this.art}}
          <img src={{this.art}} alt="" />
        {{else}}
          <HeadphonesIcon aria-hidden="true" />
        {{/if}}
      </div>

      <div class="song" aria-live="polite">
        {{#if this.track}}
          <p class="title" data-test-preview-title>{{this.track.title}}</p>
          <p class="byline">{{if this.byline this.byline "Unknown artist"}}</p>
        {{else}}
          <p class="title">Nothing to preview</p>
          <p class="byline">Press
            <HeadphonesIcon class="inline-icon" aria-hidden="true" />
            on a song to hear it here.</p>
        {{/if}}
      </div>

      <div class="controls">
        <Button
          @tooltip="Back 10 seconds"
          @disabled={{this.disabled}}
          @onClick={{this.back}}
          aria-label="Back 10 seconds"
        >
          <BackIcon class="button-icon" aria-hidden="true" />
        </Button>
        <Button
          @variant="primary"
          @disabled={{this.disabled}}
          @onClick={{this.toggle}}
          aria-label={{if this.deck.paused "Play the preview" "Pause the preview"}}
          data-test-preview-play-pause
        >
          {{#if this.deck.paused}}
            <PlayIcon class="button-icon" aria-hidden="true" />
          {{else}}
            <PauseIcon class="button-icon" aria-hidden="true" />
          {{/if}}
        </Button>
        <Button
          @tooltip="Forward 10 seconds"
          @disabled={{this.disabled}}
          @onClick={{this.forward}}
          aria-label="Forward 10 seconds"
        >
          <ForwardIcon class="button-icon" aria-hidden="true" />
        </Button>
        <Button
          @tooltip="Stop the preview"
          @disabled={{this.disabled}}
          @onClick={{this.decks.stopPreview}}
          aria-label="Stop the preview"
        >
          <StopIcon class="button-icon" aria-hidden="true" />
        </Button>
      </div>

      <SeekBar class="progress" @deck={{this.deck}} @label="Preview position" />
    </section>

    <style scoped>
      .preview-player {
        display: grid;
        grid-template-columns: auto minmax(0, 1fr) auto;
        grid-template-areas:
          "art song controls"
          "art progress progress";
        align-items: center;
        gap: var(--gap-1) var(--gap-3);
        padding: var(--padding-2) var(--padding-3);
        border: var(--border-width) var(--border-style)
          color-mix(in oklab, var(--color-page-background), var(--color-text) 15%);
        border-radius: var(--radius);
      }

      .preview-player[data-state="loaded"] {
        border-color: color-mix(in oklab, var(--color-primary) 60%, transparent);
      }

      .art {
        grid-area: art;
        display: grid;
        place-items: center;
        inline-size: 3.5rem;
        aspect-ratio: 1;
        border-radius: var(--radius);
        overflow: hidden;
        background: color-mix(in oklab, var(--color-primary) 20%, transparent);
        font-size: 1.75rem;
      }

      img {
        inline-size: 100%;
        block-size: 100%;
        object-fit: cover;
      }

      .song {
        grid-area: song;
        min-inline-size: 0;
      }

      .song p {
        margin: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .title {
        font-weight: 600;
      }

      .byline {
        font-size: 0.875rem;
        opacity: 0.8;
      }

      .inline-icon {
        vertical-align: calc((1cap - 1em) / 2);
      }

      .controls {
        grid-area: controls;
        display: flex;
        gap: var(--gap-1);
      }

      .button-icon {
        position: relative;
        top: calc((1em - 1cap) / 2);
        inline-size: 1em;
        block-size: 1em;
      }

      .progress {
        grid-area: progress;
      }

      @container (width < 34rem) {
        .preview-player {
          grid-template-columns: auto minmax(0, 1fr);
          grid-template-areas:
            "art song"
            "controls controls"
            "progress progress";
        }
      }
    </style>
  </template>
}
