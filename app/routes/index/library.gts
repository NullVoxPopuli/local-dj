import Component from "@glimmer/component";
import { cached, tracked } from "@glimmer/tracking";
import { service } from "@ember/service";

import { createRequestSubscription } from "@warp-drive/core/reactive";
import { DISPOSE } from "@warp-drive/core/signals/-leaked";
import { qp } from "ember-primitives/qp";
import { use } from "ember-resources";
import { Button } from "nvp.ui/button";
import { InlineConfirmButton } from "nvp.ui/inline-confirm-button";
import { Pagination } from "nvp.ui/pagination";
import { StatusBar } from "nvp.ui/status-bar";
import { type CellSignature, Table, type TableColumn } from "nvp.ui/table";
import { getPromiseState } from "reactiveweb/get-promise-state";
import { keepLatest } from "reactiveweb/keep-latest";

import { addToLive } from "#app/builders/live-entries.ts";
import { queryTracks } from "#app/builders/tracks.ts";
import { messageOf, statusOf } from "#app/utils/request-error.ts";
import { formatTime, parseTime } from "#app/utils/time.ts";
import FolderIcon from "~icons/material-symbols/folder-open-outline";
import AddIcon from "~icons/material-symbols/playlist-add";
import PlaylistIcon from "~icons/material-symbols/queue-music";
import UploadIcon from "~icons/material-symbols/upload";

import { ColumnPicker } from "./column-picker.gts";
import { OutputPicker } from "./output-picker.gts";
import { PreviewButton } from "./preview-button.gts";
import { PreviewPlayer } from "./preview-player.gts";
import { PreviewTitle } from "./preview-title.gts";

import type { TOC } from "@ember/component/template-only";
import type RouterService from "@ember/routing/router-service";
import type { ReactiveDataDocument } from "@warp-drive/core/reactive";
import type { Track } from "#app/data/schemas.ts";
import type DecksService from "#app/services/decks.ts";
import type DiskService from "#app/services/disk.ts";
import type LibraryColumnsService from "#app/services/library-columns.ts";
import type PlaylistsService from "#app/services/playlists.ts";
import type Store from "#app/services/store.ts";

const PreviewCell = <template><PreviewButton @track={{@row.data}} /></template> satisfies TOC<
  CellSignature<Track>
>;

const TitleCell = <template><PreviewTitle @track={{@row.data}} /></template> satisfies TOC<
  CellSignature<Track>
>;

/**
 * A long comment shows two lines. The whole comment is in the tooltip of the browser.
 */
const CommentCell = <template>
  <span class="comment" title={{@row.data.comment}}>{{@row.data.comment}}</span>

  <style scoped>
    .comment {
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      overflow: hidden;
      white-space: pre-line;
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

/**
 * No tooltip: each tooltip keeps a position updater running, which slows a resize.
 */
class DiskCell extends Component<CellSignature<Track>> {
  @service declare disk: DiskService;

  <template>
    <Button
      @variant="bare"
      @onClick={{fn this.disk.show @row.data}}
      aria-label="Show {{@row.data.title}} on disk"
      title="Show on disk"
      data-test-show-on-disk
    >
      <FolderIcon aria-hidden="true" />
    </Button>
  </template>
}

const columns: TableColumn<Track>[] = [
  { key: "preview", name: "Preview", align: "center", width: 88, Cell: PreviewCell },
  {
    key: "bpm",
    name: "BPM",
    sortable: true,
    width: 80,
    align: "end",
    nowrap: true,
    value: ({ row }) => row.data.bpm ?? "—",
  },
  {
    key: "duration",
    name: "Time",
    sortable: true,
    width: 80,
    align: "end",
    nowrap: true,
    value: ({ row }) => formatTime(row.data.duration),
  },
  { key: "title", name: "Title", sortable: true, resizable: true, Cell: TitleCell },
  { key: "artist", name: "Artist", sortable: true, resizable: true },
  { key: "album", name: "Album", sortable: true, resizable: true },
  {
    key: "year",
    name: "Year",
    sortable: true,
    resizable: true,
    width: 80,
    align: "end",
    nowrap: true,
    value: ({ row }) => row.data.year ?? "—",
  },
  { key: "comment", name: "Comment", resizable: true, Cell: CommentCell },
  { key: "disk", name: "File", align: "center", width: 64, Cell: DiskCell },
  { key: "add", name: "Live", align: "center", width: 64, Cell: AddCell },
];

/**
 * The preview button and the title always show, so a row can always play and be found.
 */
const ALWAYS_SHOWN = new Set(["preview", "title"]);

const optionalColumns = columns
  .filter((column) => !ALWAYS_SHOWN.has(column.key))
  .map(({ key, name }) => ({ key, name: name ?? key }));

/**
 * Seconds in the URL, shown as "m:ss" in the field.
 */
function timeOf(seconds: string | undefined) {
  return seconds ? formatTime(Number(seconds)) : "";
}

type TimeName = "minTime" | "maxTime";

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
  @service declare disk: DiskService;
  @service("library-columns") declare libraryColumns: LibraryColumnsService;
  @service declare router: RouterService;
  @service declare playlists: PlaylistsService;
  @service declare store: Store;

  @tracked loading: Promise<unknown> | undefined;

  @cached
  get columns() {
    return columns.filter(
      (column) => ALWAYS_SHOWN.has(column.key) || this.libraryColumns.isShown(column.key),
    );
  }

  get load() {
    return this.loading ? getPromiseState(this.loading) : undefined;
  }

  /**
   * The server has no file dialog, so the upload from this device is the way to load.
   */
  get noDialog() {
    return statusOf(this.load?.error) === 501;
  }

  /**
   * The playlist in the URL, when local-dj still knows it.
   */
  get source() {
    return this.playlists.find(
      this.router.currentRoute?.queryParams["playlist"] as string | undefined,
    );
  }

  /**
   * A new object only when the URL changes, because the subscription starts a request for each new one.
   */
  @cached
  get query() {
    const params = this.router.currentRoute?.queryParams ?? {};

    return queryTracks({
      q: params["q"] as string | undefined,
      sort: params["sort"] as string | undefined,
      page: params["page"] as string | undefined,
      playlist: this.source?.id,
      minBpm: params["minBpm"] as string | undefined,
      maxBpm: params["maxBpm"] as string | undefined,
      minTime: params["minTime"] as string | undefined,
      maxTime: params["maxTime"] as string | undefined,
    });
  }

  autorefresh = true;
  autorefreshBehavior = "refresh" as const;

  /**
   * The subscription that `<Request>` uses, so a scan or a mutation still refreshes the list.
   * `<Request>` swaps in its loading block for each new query, which rebuilds the whole table.
   * It reads `query` and the autorefresh fields from this component.
   */
  @cached
  get tracks() {
    return createRequestSubscription(this.store, this);
  }

  /**
   * The last list stays on screen while a new sort, search or page loads.
   */
  @use shown = keepLatest({
    value: () => this.tracks.result,
    when: () => this.tracks.reqState.isLoading,
  });

  willDestroy() {
    super.willDestroy();
    this.tracks[DISPOSE]();
  }

  chooseFile = () => {
    this.loading = this.playlists.chooseFile();
  };

  /**
   * Each chosen file becomes a playlist. The input clears, so the same file can load again.
   */
  uploadFiles = (event: Event) => {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);

    input.value = "";
    this.loading = Promise.all(files.map((file) => this.playlists.uploadFile(file)));
  };

  dismissLoad = () => (this.loading = undefined);

  pickSource = (event: Event) => {
    const playlist = (event.target as HTMLSelectElement).value;

    void this.router.replaceWith({ queryParams: { playlist, page: "1" } });
  };

  forgetSource = async () => {
    const { source } = this;

    if (!source) return;

    await this.playlists.forget(source);
    await this.router.replaceWith({ queryParams: { playlist: "", page: "1" } });
  };

  setBpm = (name: "minBpm" | "maxBpm", event: Event) => {
    const value = (event.target as HTMLInputElement).value;

    void this.router.replaceWith({ queryParams: { [name]: value, page: "1" } });
  };

  /**
   * The text in a time field while the DJ types, so "3" does not turn into "3:00" before the ":30".
   */
  @tracked minTimeText: string | undefined;
  @tracked maxTimeText: string | undefined;

  timeText = (name: TimeName) => {
    return this[`${name}Text`] ?? timeOf(this.router.currentRoute?.queryParams[name] as string);
  };

  /**
   * Text that is not a time yet, such as "3:", does not change the list.
   */
  typeTime = (name: TimeName, event: Event) => {
    const text = (event.target as HTMLInputElement).value;
    const seconds = parseTime(text);

    this[`${name}Text`] = text;

    if (seconds === undefined) return;

    void this.router.replaceWith({ queryParams: { [name]: String(seconds), page: "1" } });
  };

  /**
   * When the DJ leaves the field, a time shows as "m:ss".
   * Text that is not a time stays, marked invalid.
   */
  endTime = (name: TimeName, event: Event) => {
    if (parseTime((event.target as HTMLInputElement).value) === undefined) return;

    this[`${name}Text`] = undefined;
  };

  search = (event: Event) => {
    const q = (event.target as HTMLInputElement).value;

    void this.router.replaceWith({ queryParams: { q, page: "1" } });
  };

  <template>
    <section class="library" aria-labelledby="preview-heading" ...attributes>
      <header class="panel-header">
        <div class="title-row">
          <h2 id="preview-heading">Preview</h2>
          <span class="loaders">
            <Button
              @onClick={{this.chooseFile}}
              @disabled={{if this.load.isLoading "Waiting for the file dialog on the server"}}
              data-test-choose-playlist
            >
              <:start><PlaylistIcon class="button-icon" aria-hidden="true" /></:start>
              <:default>Load playlist…</:default>
            </Button>
            {{! A label, so the device's file picker opens, and the input inside keeps the keyboard focus. }}
            <label
              class="nvp__button upload"
              data-state={{if this.noDialog "suggested"}}
              title="Load a playlist file from this device"
            >
              <span><UploadIcon class="button-icon" aria-hidden="true" /></span>
              <span class="nvp__button__text">From this device</span>
              <input
                class="file"
                type="file"
                accept=".m3u,.m3u8,audio/x-mpegurl,audio/mpegurl"
                multiple
                data-test-load-playlist
                {{on "change" this.uploadFiles}}
              />
            </label>
          </span>
        </div>
        {{#if this.load.isLoading}}
          <StatusBar @variant="progress">Pick a playlist in the window that opened on the server's
            screen.</StatusBar>
        {{else if this.noDialog}}
          <StatusBar @onDismiss={{this.dismissLoad}}>This computer has no file dialog. Use From this
            device.</StatusBar>
        {{else if this.load.error}}
          <StatusBar @variant="error" @onDismiss={{this.dismissLoad}}>
            {{messageOf this.load.error}}
          </StatusBar>
        {{/if}}
        {{#if this.disk.state.error}}
          <StatusBar @variant="error" @onDismiss={{this.disk.dismiss}} data-test-disk-error>
            Could not show the file:
            {{messageOf this.disk.state.error}}
          </StatusBar>
        {{/if}}
        <div class="settings">
          {{#if this.playlists.all.length}}
            <div class="source">
              <label for="preview-source">Source</label>
              <select id="preview-source" {{on "change" this.pickSource}} data-test-source>
                <option value="" selected={{if this.source false true}}>Library</option>
                {{#each this.playlists.all as |playlist|}}
                  <option value={{playlist.id}} selected={{eq this.source playlist}}>
                    {{playlist.name}}
                  </option>
                {{/each}}
              </select>
              {{#if this.source}}
                {{! One button for both, so the focus stays on it. A new tile does not take the focus. }}
                <Button
                  @onClick={{fn this.playlists.setOpen this.source (not this.source.open)}}
                  data-test-toggle-window
                >{{if this.source.open "Close its window" "Open in a window"}}</Button>
                <InlineConfirmButton
                  @onConfirm={{this.forgetSource}}
                  @confirmLabel="Forget"
                  @pendingLabel="Forgetting…"
                  data-test-forget-playlist
                >Forget playlist</InlineConfirmButton>
              {{/if}}
            </div>
          {{/if}}
          <OutputPicker @deck={{this.decks.preview}} @label="Preview output" />
        </div>
        <PreviewPlayer />
        {{! The search is where the DJ starts, so it has the focus when the page loads. }}
        {{! template-lint-disable no-autofocus-attribute }}
        <input
          type="search"
          autofocus
          aria-label="Search songs"
          placeholder="Search title, artist, album"
          value={{qp "q"}}
          {{on "input" this.search}}
        />
        <div class="ranges">
          <div class="range" role="group" aria-labelledby="bpm-range">
            <span id="bpm-range">BPM</span>
            <input
              type="number"
              min="0"
              inputmode="numeric"
              placeholder="Min"
              aria-label="Lowest BPM"
              value={{qp "minBpm"}}
              {{on "input" (fn this.setBpm "minBpm")}}
              data-test-min-bpm
            />
            <span aria-hidden="true">–</span>
            <input
              type="number"
              min="0"
              inputmode="numeric"
              placeholder="Max"
              aria-label="Highest BPM"
              value={{qp "maxBpm"}}
              {{on "input" (fn this.setBpm "maxBpm")}}
              data-test-max-bpm
            />
          </div>
          <div class="range" role="group" aria-labelledby="time-range">
            <span id="time-range">Time</span>
            <input
              type="text"
              inputmode="numeric"
              pattern="\d+(:[0-5]\d)?"
              placeholder="0:00"
              title="Minutes, or minutes:seconds"
              aria-label="Shortest time"
              value={{this.timeText "minTime"}}
              {{on "input" (fn this.typeTime "minTime")}}
              {{on "change" (fn this.endTime "minTime")}}
              data-test-min-time
            />
            <span aria-hidden="true">–</span>
            <input
              type="text"
              inputmode="numeric"
              pattern="\d+(:[0-5]\d)?"
              placeholder="9:59"
              title="Minutes, or minutes:seconds"
              aria-label="Longest time"
              value={{this.timeText "maxTime"}}
              {{on "input" (fn this.typeTime "maxTime")}}
              {{on "change" (fn this.endTime "maxTime")}}
              data-test-max-time
            />
          </div>
          <span class="columns"><ColumnPicker @columns={{optionalColumns}} /></span>
        </div>
      </header>

      {{#if this.shown}}
        <div class="list" aria-busy={{if this.tracks.reqState.isLoading "true"}}>
          <Table @caption="Songs" @columns={{this.columns}} @data={{this.shown.data}}>
            <:empty>
              {{#if this.source}}
                No songs of
                {{this.source.name}}
                are in the library{{if (qp "q") " for this search"}}.
              {{else if (qp "q")}}
                No songs match "{{qp "q"}}".
              {{else}}
                No songs yet. Add a folder with Library folders at the top.
              {{/if}}
            </:empty>
          </Table>
        </div>
        <footer class="list-footer">
          <span class="count">
            {{total this.shown}}
            songs
          </span>
          <Pagination @totalPages={{totalPages this.shown}} />
        </footer>
      {{else if this.tracks.reqState.isError}}
        <p role="alert">Could not load the songs: {{messageOf this.tracks.reqState.reason}}</p>
      {{else}}
        <p>Loading songs…</p>
      {{/if}}
    </section>

    <style scoped>
      /**
       * As tall as the window, so only the list scrolls, and the footer is at the bottom.
       */
      .library {
        container-type: inline-size;
        display: flex;
        flex-direction: column;
        block-size: 100%;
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

      .loaders {
        display: flex;
        flex-wrap: wrap;
        gap: var(--gap-2);
      }

      .upload {
        cursor: pointer;
      }

      .upload[data-state="suggested"] {
        border-color: var(--color-primary);
      }

      .settings {
        display: grid;
        gap: var(--gap-3);
      }

      /**
       * A wide window has room for the source and the output side by side.
       * The source is wider, for the buttons of a playlist.
       */
      @container (width >= 48rem) {
        .settings {
          grid-auto-columns: minmax(0, 3fr) minmax(0, 2fr);
          grid-auto-flow: column;
          align-items: center;
        }
      }

      .source {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--gap-2);
      }

      .source label {
        font-weight: 600;
      }

      .source select {
        flex: 1 1 12rem;
        min-inline-size: 0;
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

      .upload:has(.file:focus-visible) {
        box-shadow: var(--ring-shadow);
      }

      .button-icon {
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

      .ranges {
        display: flex;
        flex-wrap: wrap;
        gap: var(--gap-2) var(--gap-4);
      }

      .columns {
        margin-inline-start: auto;
      }

      .range {
        display: flex;
        align-items: center;
        gap: var(--gap-2);
      }

      .range > span:first-child {
        min-inline-size: 2.5rem;
        font-weight: 600;
      }

      .range input {
        inline-size: 5rem;
      }

      .range input:user-invalid {
        border-color: var(--color-danger);
      }

      /**
       * In a short window, the list keeps a few rows, and the window scrolls instead.
       */
      .list {
        flex: 1;
        overflow: auto;
        min-block-size: 12rem;
      }

      .list-footer {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: var(--gap-2);
        padding-block-start: var(--padding-2);
      }

      .count {
        display: flex;
        align-items: center;
        gap: var(--gap-2);
      }
    </style>
  </template>
}
