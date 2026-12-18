import { GitHubButton } from "nvp.ui/github-button";
import { Header } from "nvp.ui/header";
import { Shell } from "nvp.ui/shell";
import { ThemeToggle } from "nvp.ui/theme-toggle";

import { FullscreenButton } from "#app/components/fullscreen-button.gts";
import { HeaderVolumes, RemainingTime } from "#app/components/header-controls.gts";
import { LibraryFolders } from "#app/components/library-folders.gts";
import { Workspace } from "#app/components/workspace.gts";

<template>
  {{! Shell keeps the theme class on <body> in step with the ThemeToggle. }}
  <Shell>
    <div class="app">
      <Header class="top" @position="top">
        <:left>
          <h1 class="name">local-dj</h1>
          <RemainingTime />
        </:left>
        <:right>
          <HeaderVolumes />
          <LibraryFolders />
          <FullscreenButton @target="workspace" />
          <GitHubButton @repo="NullVoxPopuli/local-dj"><span class="nvp__sr-only">local-dj on GitHub</span></GitHubButton>
          <ThemeToggle />
        </:right>
      </Header>

      <Workspace id="workspace" class="windows" />
    </div>
  </Shell>

  {{outlet}}

  <style scoped>
    .app {
      display: flex;
      flex-direction: column;
      block-size: 100dvh;
    }

    /**
     * On a phone, the buttons go to a second row instead of past the edge of the screen.
     */
    @media (width < 30rem) {
      .top {
        flex-wrap: wrap;
        row-gap: var(--gap-2);
      }
    }

    .name {
      margin: 0;
      white-space: nowrap;
      font-size: 1.25rem;
    }

    .windows {
      flex: 1;
      min-block-size: 0;
    }

    .windows:fullscreen {
      background-color: var(--color-page-background);
    }
  </style>
</template>
