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
  queryLibraryFolders,
  removeLibraryFolder,
  scanLibraryFolder,
} from "#app/builders/library-folders.ts";
import FolderIcon from "~icons/material-symbols/library-music-outline";

import type { LibraryFolder } from "#app/data/schemas.ts";
import type Store from "#app/services/store.ts";

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong.";
}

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

  remove = () => this.store.request(removeLibraryFolder(this.args.folder));

  <template>
    <li class="folder">
      <span class="path">{{@folder.path}}</span>
      <span class="details">
        {{@folder.trackCount}}
        songs, scanned
        {{scannedAt @folder}}
      </span>
      <span class="actions">
        {{#if this.state.isLoading}}
          <Spinner @size="small" aria-label="Scanning {{@folder.path}}" />
        {{/if}}
        <Button
          @onClick={{this.rescan}}
          @disabled={{if this.state.isLoading "Scanning now"}}
          aria-label="Scan {{@folder.path}} again"
        >Scan again</Button>
        <InlineConfirmButton
          @onConfirm={{this.remove}}
          @confirmLabel="Remove"
          @pendingLabel="Removing…"
          aria-label="Remove {{@folder.path}}"
        >Remove</InlineConfirmButton>
      </span>
      {{#if this.state.error}}
        <p class="error" role="alert">{{messageOf this.state.error}}</p>
      {{/if}}
    </li>

    <style scoped>
      .folder {
        display: grid;
        grid-template-columns: 1fr auto;
        gap: var(--gap-1) var(--gap-3);
        padding-block: var(--padding-2);
        border-block-end: var(--border-width) var(--border-style) var(--border-color);
      }

      .path {
        font-family: ui-monospace, monospace;
        overflow-wrap: anywhere;
      }

      .details {
        grid-column: 1;
        font-size: 0.875rem;
        opacity: 0.8;
      }

      .actions {
        grid-column: 2;
        grid-row: 1 / span 2;
        display: flex;
        align-items: center;
        gap: var(--gap-2);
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

  @tracked adding: Promise<unknown> | undefined;

  get state() {
    return this.adding ? getPromiseState(this.adding) : undefined;
  }

  add = (event: SubmitEvent) => {
    event.preventDefault();

    const form = event.currentTarget as HTMLFormElement;
    const { path } = dataFromEvent(event);

    this.adding = this.store
      .request(addLibraryFolder(typeof path === "string" ? path : ""))
      .then(() => form.reset());
  };

  <template>
    <Dialog as |d|>
      <Button @onClick={{d.open}} {{d.focusOnClose}}>
        <:start><FolderIcon aria-hidden="true" /></:start>
        <:default>Library folders</:default>
      </Button>

      <d.Dialog @title="Library folders" closedby="any">
        <p class="intro">local-dj looks for music in these folders and in the folders inside them.</p>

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
              <p>No folders yet.</p>
            {{/if}}
          </:content>
          <:error as |error|>
            <p role="alert">Could not load the folders: {{error.message}}</p>
          </:error>
        </Request>

        <form class="add" {{on "submit" this.add}}>
          <label for="library-folder-path">Folder on this computer</label>
          <div class="add-row">
            <input
              id="library-folder-path"
              name="path"
              required
              placeholder="/home/me/Music"
              autocomplete="off"
            />
            <Button
              type="submit"
              @variant="primary"
              @disabled={{if this.state.isLoading "Scanning the new folder"}}
            >Add folder</Button>
          </div>
          {{#if this.state.isLoading}}
            <p class="status"><Spinner @size="small" aria-hidden="true" />
              Scanning the folder. A large folder can take a few minutes.</p>
          {{else if this.state.error}}
            <p class="error" role="alert">{{messageOf this.state.error}}</p>
          {{/if}}
        </form>
      </d.Dialog>
    </Dialog>

    <style scoped>
      .intro {
        margin-block-start: 0;
      }

      .folders {
        margin: 0;
        padding: 0;
        list-style: none;
      }

      .add {
        display: grid;
        gap: var(--gap-2);
        margin-block-start: var(--padding-4);
      }

      label {
        font-weight: 600;
      }

      .add-row {
        display: flex;
        gap: var(--gap-2);
      }

      input {
        flex: 1;
        padding: var(--padding-2);
        border-radius: var(--radius);
        font: inherit;
      }

      .status,
      .error {
        display: flex;
        align-items: center;
        gap: var(--gap-2);
        margin: 0;
      }

      .error {
        color: var(--color-danger-text);
      }
    </style>
  </template>
}
