import { Request } from "@warp-drive/ember";

import { queryLiveEntries } from "#app/builders/live-entries.ts";
import { artURL } from "#app/builders/tracks.ts";
import { formatTime } from "#app/utils/time.ts";
import MusicIcon from "~icons/material-symbols/music-note";

import type { TOC } from "@ember/component/template-only";
import type { LiveEntry } from "#app/data/schemas.ts";

/**
 * The room sees what played, not what comes next, so queued songs stay a surprise.
 */
function played(entries: LiveEntry[]) {
  return entries.filter((entry) => entry.status === "played").toReversed();
}

function byline(entry: LiveEntry) {
  return [entry.track.artist, entry.track.album].filter(Boolean).join(" · ");
}

/**
 * The songs that played in this set, the last one first.
 */
export const History: TOC<{ Element: HTMLElement }> = <template>
  <section class="history" aria-labelledby="history-heading" ...attributes>
    <h2 id="history-heading" class="heading">Played</h2>

    <Request @query={{(queryLiveEntries)}} @autorefresh={{true}} @autorefreshBehavior="refresh">
      <:loading>Loading…</:loading>

      <:content as |result|>
        {{#let (played result.data) as |entries|}}
          {{#if entries.length}}
            <ol class="entries">
              {{#each entries key="id" as |entry|}}
                <li class="entry" data-test-history-entry={{entry.id}}>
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
                </li>
              {{/each}}
            </ol>
          {{else}}
            <p class="empty">Songs show here after they play.</p>
          {{/if}}
        {{/let}}
      </:content>

      <:error as |error|>
        <p role="alert">Could not load the songs that played: {{error.message}}</p>
      </:error>
    </Request>
  </section>

  <style scoped>
    .history {
      display: flex;
      flex-direction: column;
      gap: var(--gap-2);
      block-size: 100%;
      min-block-size: 0;
    }

    .heading {
      margin: 0;
      font-size: 1.125rem;
    }

    .entries {
      display: grid;
      gap: var(--gap-2);
      margin: 0;
      padding: 0;
      list-style: none;
      overflow-y: auto;
    }

    .entry {
      display: grid;
      grid-template-columns: 3rem minmax(0, 1fr) auto;
      align-items: center;
      gap: var(--gap-3);
    }

    .art {
      display: grid;
      place-items: center;
      inline-size: 3rem;
      aspect-ratio: 1;
      border-radius: var(--radius);
      overflow: hidden;
      background: color-mix(in oklab, var(--color-primary) 20%, transparent);
      font-size: 1.5rem;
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
    }

    .byline {
      font-size: 0.875rem;
      opacity: 0.8;
    }

    .time {
      font-variant-numeric: tabular-nums;
      opacity: 0.8;
    }

    .empty {
      margin: 0;
      opacity: 0.8;
    }
  </style>
</template>;
