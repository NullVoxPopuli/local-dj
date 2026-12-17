import Component from "@glimmer/component";
import { tracked } from "@glimmer/tracking";
import { service } from "@ember/service";

import { Button } from "nvp.ui/button";
import { StatusBar } from "nvp.ui/status-bar";
import { getPromiseState } from "reactiveweb/get-promise-state";

import { addToLive } from "#app/builders/live-entries.ts";
import { messageOf } from "#app/utils/request-error.ts";
import { formatTime } from "#app/utils/time.ts";
import AddIcon from "~icons/material-symbols/playlist-add";

import { PreviewButton } from "./preview-button.gts";

import type { Playlist, Track } from "#app/data/schemas.ts";
import type DecksService from "#app/services/decks.ts";
import type PlaylistsService from "#app/services/playlists.ts";
import type Store from "#app/services/store.ts";

function byline(track: Track) {
  return [track.artist, track.album].filter(Boolean).join(" · ");
}

function songs(count: number) {
  return count === 1 ? "1 song" : `${count} songs`;
}

function numberOf(index: number) {
  return index + 1;
}

function totalTime(tracks: Track[]) {
  return formatTime(tracks.reduce((total, track) => total + track.duration, 0));
}

/**
 * A loaded playlist in its own order. The songs preview on the Preview deck, like the library.
 */
export class PlaylistPreview extends Component<{ Args: { playlist: Playlist } }> {
  @service declare decks: DecksService;
  @service declare playlists: PlaylistsService;
  @service declare store: Store;

  @tracked change: Promise<unknown> | undefined;

  get state() {
    return this.change ? getPromiseState(this.change) : undefined;
  }

  get error() {
    return this.state?.error ? messageOf(this.state.error) : undefined;
  }

  addAll = () => (this.change = this.playlists.addAllToLive(this.args.playlist));

  add = (track: Track) => (this.change = this.store.request(addToLive(track)));

  dismiss = () => (this.change = undefined);

  isLoaded = (track: Track) => this.decks.preview.track?.id === track.id;

  <template>
    <section class="playlist" aria-label="Playlist {{@playlist.name}}" data-test-playlist>
      <header class="summary">
        <span>{{songs @playlist.tracks.length}} · {{totalTime @playlist.tracks}}</span>
        <Button
          @onClick={{this.addAll}}
          @disabled={{if this.state.isLoading "Adding the songs"}}
          data-test-add-all
        >
          <:start><AddIcon class="button-icon" aria-hidden="true" /></:start>
          <:default>Add all to Live</:default>
        </Button>
      </header>

      {{#if @playlist.missing.length}}
        <details class="missing">
          <summary>{{songs @playlist.missing.length}} not in the library</summary>
          <ul>
            {{#each @playlist.missing as |name|}}
              <li>{{name}}</li>
            {{/each}}
          </ul>
        </details>
      {{/if}}

      {{#if this.error}}
        <StatusBar @variant="error" @onDismiss={{this.dismiss}}>{{this.error}}</StatusBar>
      {{/if}}

      <ol class="songs">
        {{#each @playlist.tracks as |track index|}}
          <li class="song" data-state={{if (this.isLoaded track) "loaded"}} data-test-playlist-song>
            <span class="number">{{numberOf index}}</span>
            <span class="time">{{formatTime track.duration}}</span>
            <PreviewButton @track={{track}} />
            <span class="text">
              <span class="title">{{track.title}}</span>
              <span class="byline">{{byline track}}</span>
            </span>
            <Button
              @variant="bare"
              @tooltip="Add to Live"
              @onClick={{fn this.add track}}
              aria-label="Add {{track.title}} to Live"
            ><AddIcon class="row-icon" aria-hidden="true" /></Button>
          </li>
        {{else}}
          <li class="empty">None of the songs in this playlist are in the library.</li>
        {{/each}}
      </ol>
    </section>

    <style scoped>
      .playlist {
        display: grid;
        gap: var(--gap-3);
      }

      .summary {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: var(--gap-2);
      }

      .missing summary {
        cursor: pointer;
        font-size: 0.875rem;
        opacity: 0.8;
      }

      .missing ul {
        margin: var(--gap-2) 0 0;
        font-size: 0.875rem;
        opacity: 0.8;
      }

      .songs {
        margin: 0;
        padding: 0;
        list-style: none;
      }

      .song {
        display: grid;
        grid-template-columns: 2rem 3.5em auto minmax(0, 1fr) auto;
        align-items: center;
        gap: var(--gap-3);
        padding: var(--padding-1) var(--padding-2);
        border-block-end: var(--border-width) var(--border-style) var(--border-color);
      }

      .number,
      .time {
        font-variant-numeric: tabular-nums;
        font-size: 0.875rem;
        text-align: end;
      }

      .time {
        opacity: 0.8;
      }

      .text {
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

      /**
       * The song in the Preview player, also while it is paused.
       */
      .song[data-state="loaded"] .title {
        color: color-mix(in oklab, var(--color-primary), var(--color-text) 35%);
        font-weight: 600;
      }

      .row-icon {
        position: relative;
        top: calc((1em - 1cap) / 2);
        inline-size: 1.25em;
        block-size: 1.25em;
      }

      .button-icon {
        position: relative;
        top: calc((1em - 1cap) / 2);
        inline-size: 1em;
        block-size: 1em;
      }

      .empty {
        padding: var(--padding-3);
        opacity: 0.8;
      }
    </style>
  </template>
}
