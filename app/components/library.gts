import Component from "@glimmer/component";
import { tracked } from "@glimmer/tracking";
import { service } from "@ember/service";

import { Request } from "@warp-drive/ember";
import { qp } from "ember-primitives/qp";
import { Button } from "nvp.ui/button";
import { Pagination } from "nvp.ui/pagination";
import { StatusBar } from "nvp.ui/status-bar";
import { type CellSignature, Table, type TableColumn } from "nvp.ui/table";
import { getPromiseState } from "reactiveweb/get-promise-state";

import { addToLive } from "#app/builders/live-entries.ts";
import { queryTracks } from "#app/builders/tracks.ts";
import { messageOf } from "#app/utils/request-error.ts";
import { formatTime } from "#app/utils/time.ts";
import AddIcon from "~icons/material-symbols/playlist-add";
import PlaylistIcon from "~icons/material-symbols/queue-music";

import { OutputPicker } from "./output-picker.gts";
import { PreviewPlayer } from "./preview-player.gts";
import { PreviewTitle } from "./preview-title.gts";

import type { TOC } from "@ember/component/template-only";
import type RouterService from "@ember/routing/router-service";
import type { ReactiveDataDocument } from "@warp-drive/core/reactive";
import type { Track } from "#app/data/schemas.ts";
import type DecksService from "#app/services/decks.ts";
import type PlaylistsService from "#app/services/playlists.ts";
import type Store from "#app/services/store.ts";

/**
 * The title column keeps room for the title next to its preview button.
 */
const PreviewCell = <template>
  <PreviewTitle class="title-cell" @track={{@row.data}} />

  <style scoped>
    .title-cell {
      min-inline-size: 10rem;
    }
  </style>
</template> satisfies TOC<CellSignature<Track>>;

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
  @service declare playlists: PlaylistsService;

  @tracked loading: Promise<unknown> | undefined;

  get load() {
    return this.loading ? getPromiseState(this.loading) : undefined;
  }

  /**
   * Each chosen file becomes a playlist window. The input clears, so the same file can load again.
   */
  loadPlaylist = (event: Event) => {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);

    input.value = "";
    this.loading = Promise.all(files.map((file) => this.playlists.importFile(file)));
  };

  dismissLoad = () => (this.loading = undefined);

  search = (event: Event) => {
    const q = (event.target as HTMLInputElement).value;

    void this.router.replaceWith({ queryParams: { q, page: "1" } });
  };

  <template>
    <section class="library" aria-labelledby="preview-heading" ...attributes>
      <header class="panel-header">
        <div class="title-row">
          <h2 id="preview-heading">Preview</h2>
          {{! A label, so the native file picker opens, and the input inside keeps the keyboard focus. }}
          <label class="nvp__button load" data-state={{if this.load.isLoading "loading"}}>
            <PlaylistIcon class="button-icon" aria-hidden="true" />
            <span class="nvp__button__text">Load playlist</span>
            <input
              class="file"
              type="file"
              accept=".m3u,.m3u8,audio/x-mpegurl,audio/mpegurl"
              multiple
              data-test-load-playlist
              {{on "change" this.loadPlaylist}}
            />
          </label>
        </div>
        {{#if this.load.error}}
          <StatusBar @variant="error" @onDismiss={{this.dismissLoad}}>
            {{messageOf this.load.error}}
          </StatusBar>
        {{/if}}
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

      .title-row {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: var(--gap-2);
      }

      .load {
        cursor: pointer;
      }

      .load[data-state="loading"] {
        opacity: 0.6;
        pointer-events: none;
      }

      /**
       * The file input stays focusable for the keyboard, and the label shows its focus ring.
       */
      .file {
        position: absolute;
        inline-size: 1px;
        block-size: 1px;
        opacity: 0;
      }

      .load:has(.file:focus-visible) {
        box-shadow: var(--ring-shadow);
      }

      .button-icon {
        position: relative;
        top: calc((1em - 1cap) / 2);
        inline-size: 1em;
        block-size: 1em;
      }

      h2 {
        margin: 0;
        font-size: 1.25rem;
      }

      input[type="search"] {
        min-block-size: 2.5rem;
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
