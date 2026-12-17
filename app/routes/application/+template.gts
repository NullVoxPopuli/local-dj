import { Header } from "nvp.ui/header";
import { Shell } from "nvp.ui/shell";
import { ThemeToggle } from "nvp.ui/theme-toggle";

import { Library } from "#app/components/library.gts";
import { LibraryFolders } from "#app/components/library-folders.gts";
import { LiveList } from "#app/components/live-list.gts";
import { NowPlaying } from "#app/components/now-playing.gts";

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
          <ThemeToggle />
        </:right>
      </Header>

      <main class="main">
        <NowPlaying class="now-playing" />
        <Library class="preview" />
        <LiveList class="live" />
      </main>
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

    .main {
      flex: 1;
      min-block-size: 0;
      display: grid;
      grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
      grid-template-rows: auto minmax(0, 1fr);
      grid-template-areas:
        "now-playing now-playing"
        "preview live";
      gap: var(--gap-4);
      padding: var(--padding-4);
    }

    .now-playing {
      grid-area: now-playing;
    }

    .preview {
      grid-area: preview;
    }

    .live {
      grid-area: live;
    }

    @media (width < 60rem) {
      .app {
        block-size: auto;
      }

      .main {
        grid-template-columns: minmax(0, 1fr);
        grid-template-rows: auto;
        grid-template-areas:
          "now-playing"
          "live"
          "preview";
      }
    }
  </style>
</template>
