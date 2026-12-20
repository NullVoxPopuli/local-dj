import Component from "@glimmer/component";
import { cached } from "@glimmer/tracking";
import { service } from "@ember/service";

import { Tile, TileTree, windowShortcuts } from "nvp.ui/tile-tree";

import { NowPlaying } from "#components/now-playing.gts";

import { Library } from "./library.gts";
import { LiveList } from "./live-list.gts";
import { PlaylistPreview } from "./playlist-preview.gts";
import { Tools } from "./tools.gts";

import type { Playlist } from "#app/data/schemas.ts";
import type PlaylistsService from "#app/services/playlists.ts";

/**
 * The saved layout knows each tile by its index in the list, so these keep their order.
 * The playlist tiles come after them.
 */
const PANES = ["preview", "live", "now-playing", "tools"];

/**
 * Now Playing and Tools across the top, Preview and Live side by side below them.
 * The numbers are indexes in the list of tiles.
 */
const defaultLayout = {
  orientation: "vertical",
  sizes: [18, 82],
  first: { orientation: "horizontal", sizes: [75, 25], first: 2, second: 3 },
  second: { orientation: "horizontal", sizes: [55, 45], first: 0, second: 1 },
} as const;

const PLAYLIST = "playlist:";

export class Workspace extends Component<{ Element: HTMLDivElement }> {
  @service declare playlists: PlaylistsService;

  @cached
  get panes() {
    return PANES.concat(this.playlists.open.map((playlist) => `${PLAYLIST}${playlist.id}`));
  }

  playlistFor = (pane: string): Playlist | undefined =>
    pane.startsWith(PLAYLIST)
      ? this.playlists.all.find((playlist) => playlist.id === pane.slice(PLAYLIST.length))
      : undefined;

  <template>
    <TileTree
      @tiles={{this.panes}}
      @storageKey="local-dj/layout"
      @defaultLayout={{defaultLayout}}
      ...attributes
      as |pane tile|
    >
      {{#if (eq pane "preview")}}
        <Tile @title="Preview" @decorations={{false}} {{windowShortcuts tile}}>
          <Library />
        </Tile>
      {{else if (eq pane "live")}}
        <Tile @title="Live" @decorations={{false}} {{windowShortcuts tile}}>
          <LiveList />
        </Tile>
      {{else if (eq pane "now-playing")}}
        <Tile @title="Now Playing" @decorations={{false}} {{windowShortcuts tile}}>
          <NowPlaying />
        </Tile>
      {{else if (eq pane "tools")}}
        <Tile @title="Tools" @decorations={{false}} {{windowShortcuts tile}}>
          <Tools />
        </Tile>
      {{else}}
        {{#let (this.playlistFor pane) as |playlist|}}
          {{#if playlist}}
            <Tile
              @title={{playlist.name}}
              @closeLabel="Close the window of {{playlist.name}}"
              @onClose={{fn this.playlists.setOpen playlist false}}
              {{windowShortcuts tile}}
            >
              <PlaylistPreview @playlist={{playlist}} />
            </Tile>
          {{/if}}
        {{/let}}
      {{/if}}
    </TileTree>
  </template>
}
