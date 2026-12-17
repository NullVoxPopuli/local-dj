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

      <div class="layout">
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
      </div>
    </section>

    <style scoped>
      /**
       * The window decides the space, so sizes follow the container, not the viewport.
       */
      .now-playing {
        block-size: 100%;
        min-block-size: 5rem;
        container-type: size;
      }

      .layout {
        --art-size: clamp(3.5rem, min(100cqb - 1rem, 30cqi), 28rem);

        display: grid;
        grid-template-columns: var(--art-size) minmax(0, 1fr) auto;
        grid-template-areas:
          "art song controls"
          "art progress progress";
        align-content: center;
        align-items: center;
        gap: clamp(0.25rem, 3cqb, 1.5rem) clamp(0.75rem, 3cqi, 2.5rem);
        block-size: 100%;
      }

      .art {
        grid-area: art;
        display: grid;
        place-items: center;
        inline-size: var(--art-size);
        aspect-ratio: 1;
        border-radius: var(--radius);
        overflow: hidden;
        background: color-mix(in oklab, var(--color-primary) 20%, transparent);
        font-size: calc(var(--art-size) / 2);
      }

      img {
        inline-size: 100%;
        block-size: 100%;
        object-fit: cover;
      }

      .song {
        grid-area: song;
        align-self: end;
        min-inline-size: 0;
      }

      .song p {
        margin: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .title {
        font-size: clamp(1.125rem, min(12cqb, 4cqi), 3.5rem);
        font-weight: 600;
        line-height: 1.2;
      }

      .byline {
        font-size: clamp(0.875rem, min(6cqb, 2cqi), 1.75rem);
        opacity: 0.8;
      }

      .controls {
        grid-area: controls;
        align-self: end;
        display: flex;
        gap: var(--gap-2);
        font-size: clamp(1rem, min(7cqb, 2.5cqi), 2rem);
      }

      /**
       * A button keeps the browser's fixed font size and a fixed line height,
       * so these buttons take both from the controls to grow with them.
       */
      .controls :global(.nvp__button) {
        --line-height: 1.5em;
        --button-padding-y: 0.25em;
        --button-padding-x: 0.75em;

        font-size: inherit;
      }

      .progress {
        grid-area: progress;
        align-self: start;
      }

      /**
       * A tall window, such as on a phone, stacks the parts with the art on top.
       */
      @container (aspect-ratio < 4 / 5) {
        .layout {
          --art-size: clamp(4rem, min(45cqb, 80cqi), 28rem);

          grid-template-columns: minmax(0, 1fr);
          grid-template-areas:
            "art"
            "song"
            "controls"
            "progress";
          justify-items: center;
          text-align: center;
        }

        .song,
        .progress {
          justify-self: stretch;
        }

        .title {
          font-size: clamp(1.125rem, min(6cqb, 8cqi), 3rem);
        }

        .byline {
          font-size: clamp(0.875rem, min(3cqb, 4cqi), 1.5rem);
        }

        .controls {
          font-size: clamp(1rem, min(4cqb, 6cqi), 2rem);
        }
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
