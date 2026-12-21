import Component from "@glimmer/component";
import { service } from "@ember/service";

import { artURL } from "#app/builders/tracks.ts";
import { formatTime } from "#app/utils/time.ts";
import MusicIcon from "~icons/material-symbols/music-note";

import type { LiveEntry } from "#app/data/schemas.ts";
import type DecksService from "#app/services/decks.ts";

/**
 * The room sees what played and what plays now, not what comes next,
 * so queued songs stay a surprise. A song that failed never played.
 */
function played(entries: LiveEntry[]) {
  return entries.filter((entry) => entry.status === "played" || entry.status === "playing");
}

function byline(entry: LiveEntry) {
  return [entry.track.artist, entry.track.album].filter(Boolean).join(" · ");
}

/**
 * The songs of this set in the order they played, with the playing song last.
 */
export class History extends Component<{ Element: HTMLElement }> {
  @service declare decks: DecksService;

  <template>
    <section class="history" aria-labelledby="history-heading" ...attributes>
      <h2 id="history-heading" class="heading">Played</h2>

      {{#let this.decks.liveEntries as |entries|}}
        {{#if entries}}
          {{#let (played entries) as |entries|}}
            {{#if entries.length}}
              {{! In a reversed column, the scroll starts at the end and stays there as songs come. }}
              <div class="scroller">
                <ol class="entries">
                  {{#each entries key="id" as |entry|}}
                    <li
                      class="entry"
                      data-status={{entry.status}}
                      data-test-history-entry={{entry.id}}
                    >
                      <span class="art">
                        {{#let (artURL entry.track) as |art|}}
                          {{#if art}}
                            <img src={{art}} alt="" />
                          {{else}}
                            <MusicIcon aria-hidden="true" />
                          {{/if}}
                        {{/let}}
                      </span>
                      <span class="song">
                        <span class="title" data-test-history-title>{{entry.track.title}}</span>
                        <span class="byline">{{byline entry}}</span>
                      </span>
                      <span class="time">{{formatTime entry.track.duration}}</span>
                      {{#if (eq entry.status "playing")}}
                        <span class="now" data-test-currently-playing>Currently playing</span>
                      {{/if}}
                    </li>
                  {{/each}}
                </ol>
              </div>
            {{else}}
              <p class="empty">Songs show here after they play.</p>
            {{/if}}
          {{/let}}
        {{else}}
          <p>Loading…</p>
        {{/if}}
      {{/let}}
    </section>

    <style scoped>
      /**
     * The window decides the space, so sizes follow the container, as in Now Playing.
     * Each size in a row is in em of the title.
     */
      .history {
        --title-size: max(1rem, min(6cqb, 3.5cqi));

        container-type: size;
        display: flex;
        flex-direction: column;
        gap: var(--gap-2);
        block-size: 100%;
        min-block-size: 5rem;
      }

      .heading {
        margin: 0;
        font-size: calc(var(--title-size) * 0.9);
      }

      .scroller {
        display: flex;
        flex-direction: column-reverse;
        flex: 1;
        min-block-size: 0;
        overflow-y: auto;
      }

      .entries {
        display: grid;
        gap: 0.5em;
        margin: 0;
        padding: 0;
        list-style: none;
        font-size: var(--title-size);
      }

      .entry {
        position: relative;
        display: grid;
        grid-template-columns: 2.75em minmax(0, 1fr) auto;
        align-items: center;
        gap: 0.75em;
      }

      .entry[data-status="playing"] > :not(.now) {
        opacity: 0.35;
      }

      .art {
        display: grid;
        place-items: center;
        inline-size: 2.75em;
        aspect-ratio: 1;
        border-radius: var(--radius);
        overflow: hidden;
        background: color-mix(in oklab, var(--color-primary) 20%, transparent);
        font-size: 1em;
      }

      img {
        inline-size: 100%;
        block-size: 100%;
        object-fit: cover;
      }

      .song {
        display: grid;
        min-inline-size: 0;
      }

      .title,
      .byline {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .title {
        font-weight: 600;
        line-height: 1.2;
      }

      .byline {
        font-size: 0.7em;
        opacity: 0.8;
      }

      .time {
        font-size: 0.8em;
        font-variant-numeric: tabular-nums;
        opacity: 0.8;
      }

      /**
     * Over the faded row, so the room sees which song it hears.
     */
      .now {
        position: absolute;
        inset: 0;
        display: grid;
        place-items: center;
        font-weight: 700;
        letter-spacing: 0.05em;
        text-transform: uppercase;
        font-size: 0.8em;
      }

      .empty {
        margin: 0;
        opacity: 0.8;
      }
    </style>
  </template>
}
