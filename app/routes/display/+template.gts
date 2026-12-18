import { Tile, TileTree, windowShortcuts } from "nvp.ui/tile-tree";

import { History } from "#app/components/history.gts";
import { NowPlaying } from "#app/components/now-playing.gts";

/**
 * The saved layout knows each tile by its index in the list, so these keep their order.
 */
const PANES = ["now-playing", "history"];

/**
 * Now Playing on top, the songs that played below it.
 */
const defaultLayout = { orientation: "vertical", sizes: [45, 55], first: 0, second: 1 } as const;

<template>
  <TileTree
    class="display"
    @tiles={{PANES}}
    @storageKey="local-dj/display-layout"
    @defaultLayout={{defaultLayout}}
    as |pane tile|
  >
    {{#if (eq pane "now-playing")}}
      <Tile @title="Now Playing" @decorations={{false}} {{windowShortcuts tile}}>
        <NowPlaying />
      </Tile>
    {{else}}
      <Tile @title="Played" @decorations={{false}} {{windowShortcuts tile}}>
        <History />
      </Tile>
    {{/if}}
  </TileTree>

  <style scoped>
    .display {
      block-size: 100dvh;
    }
  </style>
</template>
