import Component from "@glimmer/component";
import { service } from "@ember/service";

import { Request } from "@warp-drive/ember";
import { qp } from "ember-primitives/qp";
import { Button } from "nvp.ui/button";
import { Pagination } from "nvp.ui/pagination";
import { type CellSignature, Table, type TableColumn } from "nvp.ui/table";

import { addToLive } from "#app/builders/live-entries.ts";
import { queryTracks } from "#app/builders/tracks.ts";
import { formatTime } from "#app/utils/time.ts";
import PlayIcon from "~icons/material-symbols/headphones-outline";
import PauseIcon from "~icons/material-symbols/pause";
import AddIcon from "~icons/material-symbols/playlist-add";

import { OutputPicker } from "./output-picker.gts";
import { PreviewPlayer } from "./preview-player.gts";

import type RouterService from "@ember/routing/router-service";
import type { ReactiveDataDocument } from "@warp-drive/core/reactive";
import type { Track } from "#app/data/schemas.ts";
import type DecksService from "#app/services/decks.ts";
import type Store from "#app/services/store.ts";

class PreviewCell extends Component<CellSignature<Track>> {
  @service declare decks: DecksService;

  get track() {
    return this.args.row.data;
  }

  get isLoaded() {
    return this.decks.preview.track?.id === this.track.id;
  }

  get label() {
    if (this.decks.isPreviewing(this.track)) return "Pause the preview";
    if (this.isLoaded) return "Resume the preview";

    return "Preview";
  }

  toggle = () => this.decks.togglePreview(this.track);

  <template>
    <span class="title" data-state={{if this.isLoaded "loaded"}}>
      <Button
        @variant="bare"
        @tooltip={{this.label}}
        @onClick={{this.toggle}}
        aria-label="{{this.label}}: {{this.track.title}}"
        aria-pressed={{if (this.decks.isPreviewing this.track) "true" "false"}}
      >
        {{#if (this.decks.isPreviewing this.track)}}
          <PauseIcon aria-hidden="true" />
        {{else}}
          <PlayIcon aria-hidden="true" />
        {{/if}}
      </Button>
      {{this.track.title}}
    </span>

    <style scoped>
      .title {
        display: inline-flex;
        align-items: center;
        gap: var(--gap-2);
        min-inline-size: 10rem;
      }

      /**
       * The song in the Preview player, also while it is paused.
       */
      .title[data-state="loaded"] {
        color: color-mix(in oklab, var(--color-primary), var(--color-text) 35%);
        font-weight: 600;
      }
    </style>
  </template>
}

class AddCell extends Component<CellSignature<Track>> {
  @service declare store: Store;

  add = () => this.store.request(addToLive(this.args.row.data));

  <template>
    <Button
      @variant="bare"
      @tooltip="Add to Live"
      @onClick={{this.add}}
      aria-label="Add {{@row.data.title}} to Live"
    >
      <AddIcon aria-hidden="true" />
    </Button>
  </template>
}

const columns: TableColumn<Track>[] = [
  { key: "title", name: "Title", sortable: true, Cell: PreviewCell },
  { key: "artist", name: "Artist", sortable: true },
  { key: "album", name: "Album", sortable: true },
  {
    key: "year",
    name: "Year",
    sortable: true,
    align: "end",
    nowrap: true,
    value: ({ row }) => row.data.year ?? "—",
  },
  {
    key: "bpm",
    name: "BPM",
    sortable: true,
    align: "end",
    nowrap: true,
    value: ({ row }) => row.data.bpm ?? "—",
  },
  {
    key: "duration",
    name: "Time",
    sortable: true,
    align: "end",
    nowrap: true,
    value: ({ row }) => formatTime(row.data.duration),
  },
  { key: "add", name: "Live", align: "center", Cell: AddCell },
];

function totalPages(result: ReactiveDataDocument<Track[]>) {
  return Number(result.meta?.totalPages ?? 1);
}

function total(result: ReactiveDataDocument<Track[]>) {
  return Number(result.meta?.total ?? 0);
}

/**
 * Every song in the library folders. The DJ listens here before a song goes to Live.
 */
export class Library extends Component<{ Element: HTMLElement }> {
  @service declare decks: DecksService;
  @service declare router: RouterService;

  search = (event: Event) => {
    const q = (event.target as HTMLInputElement).value;

    void this.router.replaceWith({ queryParams: { q, page: "1" } });
  };

  <template>
    <section class="library" aria-labelledby="preview-heading" ...attributes>
      <header class="panel-header">
        <h2 id="preview-heading">Preview</h2>
        <OutputPicker @deck={{this.decks.preview}} @label="Preview output" />
        <PreviewPlayer />
        <input
          type="search"
          aria-label="Search songs"
          placeholder="Search title, artist, album"
          value={{qp "q"}}
          {{on "input" this.search}}
        />
      </header>

      <Request
        @query={{queryTracks (hash q=(qp "q") sort=(qp "sort") page=(qp "page"))}}
        @autorefresh={{true}}
        @autorefreshBehavior="refresh"
      >
        <:loading>Loading songs…</:loading>

        <:content as |result|>
          <div class="list">
            <Table @caption="Songs" @columns={{columns}} @data={{result.data}}>
              <:empty>
                {{#if (qp "q")}}
                  No songs match "{{qp "q"}}".
                {{else}}
                  No songs yet. Add a folder with Library folders at the top.
                {{/if}}
              </:empty>
            </Table>
          </div>
          <footer class="list-footer">
            <span>{{total result}} songs</span>
            <Pagination @totalPages={{totalPages result}} />
          </footer>
        </:content>

        <:error as |error|>
          <p role="alert">Could not load the songs: {{error.message}}</p>
        </:error>
      </Request>
    </section>

    <style scoped>
      .library {
        container-type: inline-size;
        display: flex;
        flex-direction: column;
        min-block-size: 0;
      }

      .panel-header {
        display: grid;
        gap: var(--gap-3);
        padding-block-end: var(--padding-3);
      }

      h2 {
        margin: 0;
        font-size: 1.25rem;
      }

      input[type="search"] {
        padding: var(--padding-2);
        border-radius: var(--radius);
        font: inherit;
      }

      .list {
        flex: 1;
        overflow: auto;
        min-block-size: 0;
      }

      .list-footer {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: var(--gap-2);
        padding-block-start: var(--padding-2);
      }
    </style>
  </template>
}
