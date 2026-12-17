import { GitHubButton } from "nvp.ui/github-button";
import { Header } from "nvp.ui/header";
import { Shell } from "nvp.ui/shell";
import { ThemeToggle } from "nvp.ui/theme-toggle";
import { Window } from "nvp.ui/window";
import { WindowContainer } from "nvp.ui/window-container";

import { Library } from "#app/components/library.gts";
import { LibraryFolders } from "#app/components/library-folders.gts";
import { LiveList } from "#app/components/live-list.gts";
import { NowPlaying } from "#app/components/now-playing.gts";

/**
 * The saved layout knows each window by its index here, so keep this order.
 */
const panes = Object.freeze(["preview", "live", "now-playing"] as const);

/**
 * Now Playing across the top, Preview and Live side by side below it.
 * The numbers are indexes in `panes`.
 */
const defaultLayout = {
  orientation: "vertical",
  sizes: [18, 82],
  first: 2,
  second: { orientation: "horizontal", sizes: [55, 45], first: 0, second: 1 },
} as const;

<template>
  {{! Shell keeps the theme class on <body> in step with the ThemeToggle. }}
  <Shell>
    <div class="app">
      <Header @position="top">
        <:left>
          <h1 class="name">local-dj</h1>
        </:left>
        <:right>
          <LibraryFolders />
          <GitHubButton @repo="NullVoxPopuli/local-dj"><span class="nvp__sr-only">local-dj on GitHub</span></GitHubButton>
          <ThemeToggle />
        </:right>
      </Header>

      <WindowContainer
        class="windows"
        @windows={{panes}}
        @storageKey="local-dj/layout"
        @defaultLayout={{defaultLayout}}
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
        {{else}}
          <Window @title="Now Playing" @decorations={{false}}>
            <NowPlaying />
          </Window>
        {{/if}}
      </WindowContainer>
    </div>
  </Shell>

  {{outlet}}

  <style scoped>
    .app {
      display: flex;
      flex-direction: column;
      block-size: 100dvh;
    }

    .name {
      margin: 0;
      font-size: 1.25rem;
    }

    .windows {
      flex: 1;
      min-block-size: 0;
    }
  </style>
</template>
