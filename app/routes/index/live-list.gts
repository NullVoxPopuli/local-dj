import Component from "@glimmer/component";
import { tracked } from "@glimmer/tracking";
import { service } from "@ember/service";

import { Badge } from "nvp.ui/badge";
import { Button } from "nvp.ui/button";
import { InlineConfirmButton } from "nvp.ui/inline-confirm-button";
import { StatusBar } from "nvp.ui/status-bar";
import { getPromiseState } from "reactiveweb/get-promise-state";

import {
  clearLiveEntries,
  moveLiveEntry,
  playLiveEntry,
  removeLiveEntry,
} from "#app/builders/live-entries.ts";
import { messageOf } from "#app/utils/request-error.ts";
import { formatTime } from "#app/utils/time.ts";
import { SilenceControl } from "#components/silence.gts";
import DownIcon from "~icons/material-symbols/arrow-downward";
import UpIcon from "~icons/material-symbols/arrow-upward";
import CloseIcon from "~icons/material-symbols/close";
import ClearIcon from "~icons/material-symbols/delete-sweep";
import ExportIcon from "~icons/material-symbols/download";
import PauseIcon from "~icons/material-symbols/pause";
import NowIcon from "~icons/material-symbols/play-arrow";
import NextIcon from "~icons/material-symbols/skip-next";

import { OutputPicker } from "./output-picker.gts";

import type { LiveEntry } from "#app/data/schemas.ts";
import type DecksService from "#app/services/decks.ts";
import type Store from "#app/services/store.ts";

/**
 * The playing song and the songs that played before it are at the top, and cannot move.
 */
function firstQueued(entries: LiveEntry[]) {
  return entries.filter((entry) => entry.status !== "queued").length;
}

function isFirstQueued(entries: LiveEntry[], entry: LiveEntry) {
  return entry.position === firstQueued(entries);
}

function isLast(entries: LiveEntry[], entry: LiveEntry) {
  return entry.position === entries.length - 1;
}

function numberOf(entry: LiveEntry) {
  return entry.position + 1;
}

function songKey(entry: LiveEntry) {
  const { artist, title } = entry.track;

  return `${artist}\u0000${title}`.toLowerCase().replace(/\s+/g, " ").trim();
}

/**
 * The number of the first row with the same song, when this row repeats it:
 * the same file, or the same artist and title in another file.
 */
function repeatOf(entries: LiveEntry[], entry: LiveEntry) {
  const key = songKey(entry);
  const first = entries.find(
    (other) => other.track.id === entry.track.id || songKey(other) === key,
  );

  return first && first !== entry ? numberOf(first) : undefined;
}

function byline(entry: LiveEntry) {
  return [entry.track.artist, entry.track.album].filter(Boolean).join(" · ");
}

/**
 * The set list for the room.
 */
export class LiveList extends Component<{ Element: HTMLElement }> {
  @service declare decks: DecksService;
  @service declare store: Store;

  @tracked change: Promise<unknown> | undefined;

  get error() {
    const error: unknown = this.change ? getPromiseState(this.change).error : undefined;

    return error ? messageOf(error, "The change did not work.") : undefined;
  }

  #run(change: Promise<unknown>) {
    this.change = change;
  }

  dismiss = () => (this.change = undefined);

  togglePause = () => this.#run(this.decks.togglePause(this.decks.live));

  next = () => this.#run(this.decks.next());

  playNow = (entry: LiveEntry) => this.#run(this.store.request(playLiveEntry(entry)));

  moveUp = (entry: LiveEntry) =>
    this.#run(this.store.request(moveLiveEntry(entry, entry.position - 1)));

  moveDown = (entry: LiveEntry) =>
    this.#run(this.store.request(moveLiveEntry(entry, entry.position + 1)));

  remove = (entry: LiveEntry) => this.#run(this.store.request(removeLiveEntry(entry)));

  /**
   * Returned too, so the confirm step shows that it is working until the server answers.
   */
  clear = () => {
    const change = this.store.request(clearLiveEntries());

    this.#run(change);

    return change;
  };

  <template>
    <section class="live" aria-labelledby="live-heading" ...attributes>
      <header class="panel-header">
        <div class="title-row">
          <h2 id="live-heading">Live</h2>
          <div class="transport">
            <Button
              @variant="primary"
              @onClick={{this.togglePause}}
              aria-label={{if this.decks.live.paused "Play" "Pause"}}
              data-test-play-pause
            >
              <:start>
                {{#if this.decks.live.paused}}
                  <NowIcon class="button-icon" aria-hidden="true" />
                {{else}}
                  <PauseIcon class="button-icon" aria-hidden="true" />
                {{/if}}
              </:start>
              <:default>{{if this.decks.live.paused "Play" "Pause"}}</:default>
            </Button>
            <Button @onClick={{this.next}} aria-label="Next song">
              <:start><NextIcon class="button-icon" aria-hidden="true" /></:start>
              <:default>Next</:default>
            </Button>
            {{! A plain link, so the browser saves the file the server names. }}
            <a
              class="nvp__button export"
              href="/api/live-entries/playlist.m3u8"
              download
              data-test-export-playlist
            >
              <span><ExportIcon class="button-icon" aria-hidden="true" /></span>
              <span class="nvp__button__text">Export playlist</span>
            </a>
            <InlineConfirmButton
              @onConfirm={{this.clear}}
              @tooltip="The playing song stays"
              @confirmLabel="Clear"
              @pendingLabel="Clearing…"
              data-test-clear-live
            >
              <span class="icon-label">
                <ClearIcon class="button-icon" aria-hidden="true" />
                Clear list
              </span>
            </InlineConfirmButton>
          </div>
        </div>
        <div class="settings">
          <OutputPicker @deck={{this.decks.live}} @label="Live output" />
          <SilenceControl />
        </div>
      </header>

      {{#if this.error}}
        <StatusBar @variant="error" @onDismiss={{this.dismiss}}>{{this.error}}</StatusBar>
      {{/if}}

      {{#let this.decks.liveEntries as |entries|}}
        {{#if entries}}
          {{#if entries.length}}
            <ol class="entries">
              {{#each entries as |entry|}}
                {{#let (repeatOf entries entry) as |firstNumber|}}
                  <li
                    class="entry"
                    data-status={{entry.status}}
                    data-repeat={{if firstNumber "repeat"}}
                    data-test-live-entry={{entry.id}}
                  >
                    <span class="number">{{numberOf entry}}</span>
                    <span class="time">{{formatTime entry.track.duration}}</span>
                    <span class="song">
                      <span class="title" data-test-live-title>{{entry.track.title}}</span>
                      <span class="byline">
                        {{#if firstNumber}}
                          <span class="repeat" data-test-repeat>Repeat of {{firstNumber}} ·</span>
                        {{/if}}
                        {{byline entry}}
                      </span>
                      {{#if entry.error}}
                        <span class="failure" data-test-live-error>{{entry.error}}</span>
                      {{/if}}
                    </span>

                    <span class="actions">
                      {{#if (eq entry.status "playing")}}
                        <Badge @variant="primary">Playing</Badge>
                      {{else if (eq entry.status "played")}}
                        <Badge>Played</Badge>
                      {{else if (eq entry.status "failed")}}
                        <Badge @variant="danger">Failed</Badge>
                      {{else}}
                        <Button
                          @variant="bare"
                          @tooltip="Play now"
                          @onClick={{fn this.playNow entry}}
                          aria-label="Play {{entry.track.title}} now"
                        ><NowIcon aria-hidden="true" /></Button>
                        <Button
                          @variant="bare"
                          @tooltip="Move up"
                          @disabled={{if
                            (isFirstQueued entries entry)
                            "Songs that played stay above"
                          }}
                          @onClick={{fn this.moveUp entry}}
                          aria-label="Move {{entry.track.title}} up"
                        ><UpIcon aria-hidden="true" /></Button>
                        <Button
                          @variant="bare"
                          @tooltip="Move down"
                          @disabled={{if (isLast entries entry) "This is the last song"}}
                          @onClick={{fn this.moveDown entry}}
                          aria-label="Move {{entry.track.title}} down"
                        ><DownIcon aria-hidden="true" /></Button>
                        <Button
                          @variant="bare"
                          @tooltip="Remove from Live"
                          @onClick={{fn this.remove entry}}
                          aria-label="Remove {{entry.track.title}} from Live"
                        ><CloseIcon aria-hidden="true" /></Button>
                      {{/if}}
                    </span>
                  </li>
                {{/let}}
              {{/each}}
            </ol>
          {{else}}
            <p class="empty">Nothing in Live yet. Add songs from Preview with the
              <strong>Add to Live</strong>
              button.</p>
          {{/if}}
        {{else}}
          <p>Loading Live…</p>
        {{/if}}
      {{/let}}
    </section>

    <style scoped>
      .live {
        container-type: inline-size;
        display: flex;
        flex-direction: column;
        block-size: 100%;
        min-block-size: 0;
      }

      .panel-header {
        display: grid;
        gap: var(--gap-3);
        padding-block-end: var(--padding-3);
      }

      .title-row {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: var(--gap-2);
      }

      .settings {
        display: grid;
        gap: var(--gap-3);
      }

      /**
       * A wide window has room for the output and the silence side by side.
       */
      @container (width >= 48rem) {
        .settings {
          grid-auto-columns: minmax(0, 1fr);
          grid-auto-flow: column;
          align-items: center;
        }
      }

      .transport {
        display: flex;
        flex-wrap: wrap;
        gap: var(--gap-2);
      }

      /**
       * A link in the look of a button.
       */
      .export {
        color: inherit;
        text-decoration: none;
      }

      .button-icon {
        inline-size: 1em;
        block-size: 1em;
      }

      /* InlineConfirmButton has no <:start> block, so the icon shares the text span and misses the button gap. */
      .icon-label {
        display: inline-flex;
        align-items: center;
        gap: var(--gap);
      }

      h2 {
        margin: 0;
        font-size: 1.25rem;
      }

      .entries {
        flex: 1;
        overflow: auto;
        min-block-size: 0;
        margin: 0;
        padding: 0;
        list-style: none;
      }

      .entry {
        display: grid;
        grid-template-columns: 2.5rem 3.5em minmax(0, 1fr) auto;
        align-items: center;
        gap: var(--gap-3);
        padding: var(--padding-2);
        border-block-end: var(--border-width) var(--border-style) var(--border-color);
      }

      /**
       * A song that is already in the set, so the DJ sees it before it plays twice.
       */
      .entry[data-repeat="repeat"] .title,
      .entry[data-repeat="repeat"] .time,
      .repeat {
        color: var(--color-danger-text);
      }

      .repeat {
        font-weight: 600;
      }

      .entry[data-status="played"] {
        opacity: 0.6;
      }

      .failure {
        display: block;
        color: var(--color-danger-text);
        font-size: 0.875rem;
      }

      .entry[data-status="playing"] {
        background: color-mix(in oklab, var(--color-primary) 15%, transparent);
        border-radius: var(--radius);
      }

      .number,
      .time {
        font-variant-numeric: tabular-nums;
        font-size: 0.875rem;
      }

      .number,
      .time {
        text-align: end;
      }

      .time {
        opacity: 0.8;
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

      .byline {
        font-size: 0.875rem;
        opacity: 0.8;
      }

      .actions {
        display: flex;
        align-items: center;
        justify-content: end;
        gap: var(--gap-1);
        min-inline-size: 9rem;
      }

      /**
       * In a narrow window, the buttons go under the song, so the title keeps its width.
       */
      @container (width < 30rem) {
        .entry {
          grid-template-columns: 2rem 3.5em minmax(0, 1fr);
          row-gap: var(--gap-1);
        }

        .actions {
          grid-column: 2 / -1;
          justify-content: start;
          min-inline-size: 0;
        }
      }

      .empty {
        margin: 0;
      }
    </style>
  </template>
}
