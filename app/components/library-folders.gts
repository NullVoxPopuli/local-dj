import Component from "@glimmer/component";
import { tracked } from "@glimmer/tracking";
import { service } from "@ember/service";

import { Request } from "@warp-drive/ember";
import { dataFromEvent } from "ember-primitives/components/form";
import { Button } from "nvp.ui/button";
import { Dialog } from "nvp.ui/dialog";
import { InlineConfirmButton } from "nvp.ui/inline-confirm-button";
import { Spinner } from "nvp.ui/spinner";
import { getPromiseState } from "reactiveweb/get-promise-state";

import {
  addLibraryFolder,
  openFolderDialog,
  queryLibraryFolders,
  removeLibraryFolder,
  scanLibraryFolder,
  setLibraryFolderFilters,
} from "#app/builders/library-folders.ts";
import { messageOf, statusOf } from "#app/utils/request-error.ts";
import AddFolderIcon from "~icons/material-symbols/create-new-folder-outline";
import DeleteIcon from "~icons/material-symbols/delete-outline";
import FolderIcon from "~icons/material-symbols/folder-outline";
import LibraryIcon from "~icons/material-symbols/library-music-outline";
import ScanIcon from "~icons/material-symbols/refresh";

import type { LibraryFolder } from "#app/data/schemas.ts";
import type Store from "#app/services/store.ts";

function hasNoDialog(error: unknown) {
  return statusOf(error) === 501;
}

/**
 * A pattern per line in the form, a list in the folder.
 */
const lines = (value: unknown) => (typeof value === "string" ? value.split("\n") : []);
const text = (patterns: string[] | undefined) => (patterns ?? []).join("\n");
const join = (patterns: string[]) => patterns.join(", ");

function scannedAt(folder: LibraryFolder) {
  return folder.scannedAt ? new Date(folder.scannedAt).toLocaleString() : "never";
}

class FolderRow extends Component<{ Args: { folder: LibraryFolder } }> {
  @service declare store: Store;

  @tracked scan: Promise<unknown> | undefined;

  get state() {
    return this.scan ? getPromiseState(this.scan) : undefined;
  }

  rescan = () => (this.scan = this.store.request(scanLibraryFolder(this.args.folder)));

  /**
   * Saving scans the folder again, so it shows as a scan.
   */
  saveFilters = (event: SubmitEvent) => {
    event.preventDefault();

    const { include, exclude } = dataFromEvent(event);

    this.scan = this.store.request(
      setLibraryFolderFilters(this.args.folder, {
        include: lines(include),
        exclude: lines(exclude),
      }),
    );
  };

  remove = () => this.store.request(removeLibraryFolder(this.args.folder));

  <template>
    <li class="folder">
      <FolderIcon class="icon" aria-hidden="true" />
      <span class="text">
        <span class="path">{{@folder.path}}</span>
        <span class="details">
          {{#if this.state.isLoading}}
            <Spinner @size="small" aria-hidden="true" />
            Scanning…
          {{else}}
            {{@folder.trackCount}}
            songs · scanned
            {{scannedAt @folder}}
          {{/if}}
        </span>
        {{#if @folder.include.length}}
          <span class="patterns" data-test-include>Only: {{join @folder.include}}</span>
        {{/if}}
        {{#if @folder.exclude.length}}
          <span class="patterns" data-test-exclude>Not: {{join @folder.exclude}}</span>
        {{/if}}
      </span>
      <span class="actions">
        <Button
          @tooltip="Scan again"
          @onClick={{this.rescan}}
          @disabled={{if this.state.isLoading "Scanning now"}}
          aria-label="Scan {{@folder.path}} again"
        ><ScanIcon class="button-icon" aria-hidden="true" /></Button>
        <InlineConfirmButton
          @onConfirm={{this.remove}}
          @label="Remove {{@folder.path}}"
          @confirmLabel="Remove"
          @pendingLabel="Removing…"
        ><DeleteIcon class="button-icon" aria-hidden="true" /></InlineConfirmButton>
      </span>
      <details class="filters">
        <summary>Filters</summary>
        <form class="filter-form" {{on "submit" this.saveFilters}} data-test-filters>
          <p class="hint">Glob patterns, one per line, for paths inside this folder. A pattern with
            no "/" matches the file name in any subfolder, such as
            <code>*.flac</code>. Case does not matter.</p>
          <label>
            Include only
            <textarea name="include" rows="2" placeholder="*.flac" spellcheck="false">{{text
                @folder.include
              }}</textarea>
          </label>
          <label>
            Exclude
            <textarea name="exclude" rows="2" placeholder="Samples/**" spellcheck="false">{{text
                @folder.exclude
              }}</textarea>
          </label>
          <Button
            class="save"
            type="submit"
            @disabled={{if this.state.isLoading "Scanning now"}}
          >Save and scan</Button>
        </form>
      </details>
      {{#if this.state.error}}
        <p class="error" role="alert">{{messageOf this.state.error}}</p>
      {{/if}}
    </li>

    <style scoped>
      .folder {
        display: grid;
        grid-template-columns: auto minmax(0, 1fr) auto;
        align-items: center;
        gap: var(--gap-2) var(--gap-3);
        padding: var(--padding-2) var(--padding-3);
        border: var(--border-width) var(--border-style)
          color-mix(in oklab, var(--color-page-background), var(--color-text) 15%);
        border-radius: var(--radius);
      }

      .icon {
        font-size: 1.5rem;
        opacity: 0.8;
      }

      .text {
        display: grid;
        gap: var(--gap-1);
        min-inline-size: 0;
      }

      .path {
        font-family: ui-monospace, monospace;
        font-size: 0.875rem;
        line-height: 1.4;
        overflow-wrap: anywhere;
      }

      .details {
        display: flex;
        align-items: center;
        gap: var(--gap-2);
        font-size: 0.8125rem;
        opacity: 0.75;
      }

      .actions {
        display: flex;
        align-items: center;
        gap: var(--gap-2);
      }

      .button-icon {
        position: relative;
        top: calc((1em - 1cap) / 2);
        inline-size: 1em;
        block-size: 1em;
      }

      .patterns {
        font-family: ui-monospace, monospace;
        font-size: 0.8125rem;
        opacity: 0.75;
        overflow-wrap: anywhere;
      }

      .filters {
        grid-column: 1 / -1;
      }

      .filters summary {
        cursor: pointer;
        font-size: 0.875rem;
      }

      .filter-form {
        display: grid;
        gap: var(--gap-2);
        padding-block-start: var(--padding-2);
      }

      .filter-form label {
        display: grid;
        gap: var(--gap-1);
        font-size: 0.875rem;
        font-weight: 600;
      }

      .filter-form textarea {
        font-family: ui-monospace, monospace;
        resize: vertical;
      }

      .save {
        justify-self: start;
      }

      .hint {
        margin: 0;
        font-size: 0.8125rem;
        opacity: 0.75;
      }

      .error {
        grid-column: 1 / -1;
        margin: 0;
        color: var(--color-danger-text);
      }
    </style>
  </template>
}

/**
 * The folders that local-dj scans for music.
 */
export class LibraryFolders extends Component {
  @service declare store: Store;

  @tracked choosing: Promise<unknown> | undefined;
  @tracked adding: Promise<unknown> | undefined;

  get choice() {
    return this.choosing ? getPromiseState(this.choosing) : undefined;
  }

  get scan() {
    return this.adding ? getPromiseState(this.adding) : undefined;
  }

  get isBusy() {
    return Boolean(this.choice?.isLoading || this.scan?.isLoading);
  }

  get noDialog() {
    return hasNoDialog(this.choice?.error);
  }

  #add(path: string) {
    this.adding = this.store.request(addLibraryFolder(path));

    return this.adding;
  }

  choose = () => {
    this.adding = undefined;
    this.choosing = this.store.request(openFolderDialog()).then(({ content }) => {
      if (content.meta.path) return this.#add(content.meta.path);
    });
  };

  type = (event: SubmitEvent) => {
    event.preventDefault();

    const form = event.currentTarget as HTMLFormElement;
    const { path } = dataFromEvent(event);

    /**
     * A refused path shows through `this.scan`, so the form only resets on success.
     */
    this.#add(typeof path === "string" ? path : "").then(
      () => form.reset(),
      () => undefined,
    );
  };

  <template>
    <Dialog as |d|>
      <Button class="open-button" @onClick={{d.open}} {{d.focusOnClose}} data-test-library-folders>
        <span class="open-content">
          <LibraryIcon class="open-icon" aria-hidden="true" />
          <span class="open-label">Library folders</span>
        </span>
      </Button>

      <d.Dialog @title="Library folders" closedby="any" class="library-folders">
        <:default>
          <p class="intro">local-dj plays the music in these folders, and in the folders inside
            them.</p>

          <Request
            @query={{(queryLibraryFolders)}}
            @autorefresh={{true}}
            @autorefreshBehavior="refresh"
          >
            <:loading>Loading folders…</:loading>
            <:content as |result|>
              {{#if result.data.length}}
                <ul class="folders">
                  {{#each result.data as |folder|}}
                    <FolderRow @folder={{folder}} />
                  {{/each}}
                </ul>
              {{else}}
                <p class="empty">
                  <FolderIcon aria-hidden="true" />
                  No folders yet.
                </p>
              {{/if}}
            </:content>
            <:error as |error|>
              <p role="alert">Could not load the folders: {{error.message}}</p>
            </:error>
          </Request>

          <div class="status" aria-live="polite">
            {{~#if this.choice.isLoading}}
              <Spinner @size="small" aria-hidden="true" />
              Pick a folder in the window that opened on the server's screen.
            {{else if this.scan.isLoading}}
              <Spinner @size="small" aria-hidden="true" />
              Scanning the folder. A large folder can take a few minutes.
            {{else if this.scan.error}}
              <span class="error" role="alert">{{messageOf this.scan.error}}</span>
            {{else if this.noDialog}}
              This computer has no folder dialog. Type the path below.
            {{else if this.choice.error}}
              <span class="error" role="alert">{{messageOf this.choice.error}}</span>
            {{/if~}}
          </div>

          <details class="type-path" open={{this.noDialog}}>
            <summary>Type a path instead</summary>
            <p class="hint">For example, when this browser is on a phone and the server is on
              another computer.</p>
            <form class="path-form" {{on "submit" this.type}}>
              <input
                name="path"
                required
                aria-label="Folder path on the server"
                placeholder="/home/me/Music"
                autocomplete="off"
                spellcheck="false"
              />
              <Button
                type="submit"
                @disabled={{if this.isBusy "Wait for the folder that is being added"}}
              >Add</Button>
            </form>
          </details>
        </:default>

        <:footer>
          <Button
            @variant="primary"
            @onClick={{this.choose}}
            @disabled={{if this.isBusy "Wait for the folder that is being added"}}
          >
            <:start><AddFolderIcon class="open-icon" aria-hidden="true" /></:start>
            <:default>Add a folder…</:default>
          </Button>
        </:footer>
      </d.Dialog>
    </Dialog>

    <style scoped>
      /**
       * The same size as the icons of nvp.ui, so the header buttons have one height.
       */
      /**
       * The icon and the label are the button's own grid items, so a hidden label leaves no gap.
       */
      .open-content {
        display: contents;
      }

      .open-icon {
        position: relative;
        top: calc((1em - 1cap) / 2);
        inline-size: 1em;
        block-size: 1em;
      }

      /**
       * On a narrow screen, the header button shows only its icon, and screen readers still read the label.
       */
      @media (width < 40rem) {
        .open-button {
          --button-padding-x: calc(var(--button-padding-y) + (var(--line-height) - 1em) / 2);
        }

        .open-label {
          position: absolute;
          inline-size: 1px;
          block-size: 1px;
          overflow: hidden;
          clip-path: inset(50%);
          white-space: nowrap;
        }
      }

      .library-folders {
        inline-size: min(40rem, 100vw - 2rem);
      }

      .intro {
        margin-block-start: 0;
        opacity: 0.85;
      }

      .folders {
        display: grid;
        gap: var(--gap-2);
        margin: 0;
        padding: 0;
        list-style: none;
      }

      .empty {
        display: flex;
        align-items: center;
        gap: var(--gap-2);
        margin: 0;
        padding: var(--padding-4);
        border: var(--border-width) dashed
          color-mix(in oklab, var(--color-page-background), var(--color-text) 25%);
        border-radius: var(--radius);
        justify-content: center;
        opacity: 0.8;
      }

      /**
       * The live region stays on the page, so screen readers hear new messages,
       * but it takes no space while it is empty.
       */
      .status:empty {
        margin: 0;
        min-block-size: 0;
      }

      .status {
        display: flex;
        align-items: center;
        gap: var(--gap-2);
        min-block-size: 1.5rem;
        margin-block: var(--padding-3);
        font-size: 0.875rem;
      }

      .error {
        color: var(--color-danger-text);
      }

      /**
       * The margin collapses with the status line above it when that line shows.
       */
      .type-path {
        margin-block-start: var(--padding-3);
      }

      .type-path summary {
        cursor: pointer;
        font-size: 0.875rem;
        opacity: 0.85;
      }

      .hint {
        margin: var(--gap-2) 0;
        font-size: 0.8125rem;
        opacity: 0.75;
      }

      .path-form {
        display: flex;
        align-items: stretch;
        gap: var(--gap-2);
      }

      input {
        flex: 1;
        min-inline-size: 0;
        font: inherit;
        font-family: ui-monospace, monospace;
        font-size: 0.875rem;
      }
    </style>
  </template>
}
