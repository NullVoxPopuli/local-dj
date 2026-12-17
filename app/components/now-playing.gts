import Component from "@glimmer/component";
import { service } from "@ember/service";

import { Button } from "nvp.ui/button";

import { artURL } from "#app/builders/tracks.ts";
import MusicIcon from "~icons/material-symbols/music-note";
import PauseIcon from "~icons/material-symbols/pause";
import PlayIcon from "~icons/material-symbols/play-arrow";
import NextIcon from "~icons/material-symbols/skip-next";

import { SeekBar } from "./seek-bar.gts";

import type DecksService from "#app/services/decks.ts";

/**
 * The song that the room hears.
 */
export class NowPlaying extends Component<{ Element: HTMLElement }> {
  @service declare decks: DecksService;

  get deck() {
    return this.decks.live;
  }

  get track() {
    return this.deck.track;
  }

  toggle = () => this.decks.togglePause(this.deck);

  get art() {
    return this.track ? artURL(this.track) : undefined;
  }

  get byline() {
    return [this.track?.artist, this.track?.album].filter(Boolean).join(" · ");
  }

  <template>
    <section class="now-playing" aria-labelledby="now-playing-heading" ...attributes>
      <h2 id="now-playing-heading" class="sr-only">Now Playing</h2>

      <div class="art">
        {{#if this.art}}
          <img src={{this.art}} alt="" />
        {{else}}
          <MusicIcon aria-hidden="true" />
        {{/if}}
      </div>

      <div class="song" aria-live="polite">
        {{#if this.track}}
          <p class="title" data-test-now-playing-title>{{this.track.title}}</p>
          <p class="byline">{{this.byline}}</p>
        {{else}}
          <p class="title">Nothing is playing</p>
          <p class="byline">Add songs to Live, then press play.</p>
        {{/if}}
      </div>

      <div class="controls">
        <Button
          @variant="primary"
          @onClick={{this.toggle}}
          aria-label={{if this.deck.paused "Play" "Pause"}}
          data-test-play-pause
        >
          {{#if this.deck.paused}}
            <PlayIcon aria-hidden="true" />
          {{else}}
            <PauseIcon aria-hidden="true" />
          {{/if}}
        </Button>
        <Button
          @tooltip="Play the next song in Live"
          @onClick={{this.decks.next}}
          aria-label="Next song"
        >
          <NextIcon aria-hidden="true" />
        </Button>
      </div>

      <SeekBar class="progress" @deck={{this.deck}} @label="Song position" />
    </section>

    <style scoped>
      .now-playing {
        display: grid;
        grid-template-columns: auto 1fr auto;
        grid-template-areas:
          "art song controls"
          "art progress progress";
        align-items: center;
        gap: var(--gap-2) var(--gap-4);
        padding: var(--padding-3) var(--padding-4);
        border-radius: var(--radius);
        background: var(--surface-background-color, transparent);
        box-shadow: var(--shadow-md);
      }

      .art {
        grid-area: art;
        display: grid;
        place-items: center;
        inline-size: 5rem;
        aspect-ratio: 1;
        border-radius: var(--radius);
        overflow: hidden;
        background: color-mix(in oklab, var(--color-primary) 20%, transparent);
        font-size: 2.5rem;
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
        font-size: 1.25rem;
        font-weight: 600;
      }

      .byline {
        opacity: 0.8;
      }

      .controls {
        grid-area: controls;
        display: flex;
        gap: var(--gap-2);
      }

      .progress {
        grid-area: progress;
      }

      .sr-only {
        position: absolute;
        inline-size: 1px;
        block-size: 1px;
        overflow: hidden;
        clip-path: inset(50%);
        white-space: nowrap;
      }
    </style>
  </template>
}
