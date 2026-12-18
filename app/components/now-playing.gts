import Component from "@glimmer/component";
import { service } from "@ember/service";

import { artURL } from "#app/builders/tracks.ts";
import MusicIcon from "~icons/material-symbols/music-note";

import { nextSongIn, SilenceProgress } from "./silence.gts";
import { WaveformBar } from "./waveform-bar.gts";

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
          {{#if this.deck.gapLeft}}
            {{! The live region announces the silence once, not each second of it. }}
            <p class="title">
              <span class="sr-only">Silence before the next song</span>
              <span aria-hidden="true" data-test-now-playing-silence>{{nextSongIn this.deck}}</span>
            </p>
            <p class="byline">Time to get on or off the floor.</p>
          {{else if this.track}}
            <p class="title" data-test-now-playing-title>{{this.track.title}}</p>
            <p class="byline">{{this.byline}}</p>
          {{else}}
            <p class="title">Nothing is playing</p>
            <p class="byline">Add songs to Live, then press play.</p>
          {{/if}}
        </div>

        {{#if this.deck.gapLeft}}
          <SilenceProgress class="progress silence" @deck={{this.deck}} />
        {{else}}
          <WaveformBar class="progress" @deck={{this.deck}} @label="Song position" />
        {{/if}}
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
        --art-size: max(3.5rem, min(100cqb - 1rem, 50cqi));
        --seek-time-size: max(0.875rem, min(5cqb, 1.6cqi));

        display: grid;
        grid-template-columns: var(--art-size) minmax(0, 1fr);

        /**
         * The waveform takes all the height under the title.
         */
        grid-template-rows: auto minmax(2.5rem, 1fr);
        grid-template-areas:
          "art song"
          "art progress";
        gap: max(0.25rem, 3cqb) max(0.75rem, 2.5cqi);
        block-size: 100%;
      }

      .art {
        grid-area: art;
        align-self: center;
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
        min-inline-size: 0;
      }

      .song p {
        margin: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .title {
        font-size: max(1.125rem, min(12cqb, 5cqi));
        font-weight: 600;
        line-height: 1.2;
      }

      .byline {
        font-size: max(0.875rem, min(6cqb, 2.2cqi));
        opacity: 0.8;
      }

      .progress {
        grid-area: progress;
      }

      .silence {
        align-self: center;
        block-size: max(0.75rem, 8cqb);
      }

      /**
       * A window that is not much wider than it is tall stacks the parts with the art on top.
       * Side by side, the art would take half of the width from the waveform.
       */
      @container (aspect-ratio < 2 / 1) {
        .layout {
          --art-size: max(4rem, min(45cqb, 90cqi));
          --seek-time-size: max(0.875rem, min(2.5cqb, 4cqi));

          grid-template-columns: minmax(0, 1fr);
          grid-template-rows: auto auto minmax(3rem, 1fr);
          grid-template-areas:
            "art"
            "song"
            "progress";
          justify-items: center;
          text-align: center;
        }

        .song,
        .progress {
          justify-self: stretch;
        }

        .title {
          font-size: max(1.125rem, min(6cqb, 8cqi));
        }

        .byline {
          font-size: max(0.875rem, min(3cqb, 4cqi));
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
