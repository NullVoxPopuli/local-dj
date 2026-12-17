import { GitHubButton } from "nvp.ui/github-button";
import { Header } from "nvp.ui/header";
import { Shell } from "nvp.ui/shell";
import { ThemeToggle } from "nvp.ui/theme-toggle";

import { FullscreenButton } from "#app/components/fullscreen-button.gts";
import { LibraryFolders } from "#app/components/library-folders.gts";
import { Workspace } from "#app/components/workspace.gts";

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

    .name {
      margin: 0;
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
