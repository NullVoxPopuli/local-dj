import Component from "@glimmer/component";
import { cached } from "@glimmer/tracking";
import { service } from "@ember/service";

import { Window } from "nvp.ui/window";
import { WindowContainer } from "nvp.ui/window-container";

import { Library } from "./library.gts";
import { LiveList } from "./live-list.gts";
import { NowPlaying } from "./now-playing.gts";
import { PlaylistPreview } from "./playlist-preview.gts";

import type { Playlist } from "#app/data/schemas.ts";
import type PlaylistsService from "#app/services/playlists.ts";

/**
 * The saved layout knows each window by its index in the list, so these keep their order,
 * and playlist windows come after them.
 */
const PANES = ["preview", "live", "now-playing"];

/**
 * Now Playing across the top, Preview and Live side by side below it.
 * The numbers are indexes in the list of windows.
 */
const defaultLayout = {
  orientation: "vertical",
  sizes: [18, 82],
  first: 2,
  second: { orientation: "horizontal", sizes: [55, 45], first: 0, second: 1 },
} as const;

const PLAYLIST = "playlist:";

export class Workspace extends Component<{ Element: HTMLDivElement }> {
  @service declare playlists: PlaylistsService;

  @cached
  get windows() {
    return PANES.concat(this.playlists.open.map((playlist) => `${PLAYLIST}${playlist.id}`));
  }

  playlistFor = (pane: string): Playlist | undefined =>
    pane.startsWith(PLAYLIST)
      ? this.playlists.all.find((playlist) => playlist.id === pane.slice(PLAYLIST.length))
      : undefined;

  <template>
    <WindowContainer
      @windows={{this.windows}}
      @storageKey="local-dj/layout"
      @defaultLayout={{defaultLayout}}
      ...attributes
      as |pane|
    >
      {{#if (eq pane "preview")}}
        <Window @title="Preview" @decorations={{false}}>
          <Library />
        </Window>
      {{else if (eq pane "live")}}
        <Window @title="Live" @decorations={{false}}>
          <LiveList />
        </Window>
      {{else if (eq pane "now-playing")}}
        <Window @title="Now Playing" @decorations={{false}}>
          <NowPlaying />
        </Window>
      {{else}}
        {{#let (this.playlistFor pane) as |playlist|}}
          {{#if playlist}}
            <Window
              @title={{playlist.name}}
              @closeLabel="Close the window of {{playlist.name}}"
              @onClose={{fn this.playlists.setOpen playlist false}}
            >
              <PlaylistPreview @playlist={{playlist}} />
            </Window>
          {{/if}}
        {{/let}}
      {{/if}}
    </WindowContainer>
  </template>
}
