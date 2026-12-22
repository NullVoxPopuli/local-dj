# Contributing to local-dj

## How it works

- `server/` is the API server. It keeps the library, the Live list, and the playlists, and it plays the music.
- `app/` is the web page, an Ember app. It is a remote control for the server.
- `desktop/` is the desktop app. Electron starts the server in its main process and shows the web page in a window.

Preview and Live each run their own [mpv](https://mpv.io) process, so each can play to its own audio device at the same time.
When a Live song ends, the server starts the next one, also when no page is open.

## Data

local-dj keeps its data in `~/.local/share/local-dj/`: the songs it found in `tracks.json`, everything else in `state.json`.

- Set `LOCAL_DJ_DATA` to use another folder.
- Set `PORT` to use another port. The default port is 4300.
- Set `LOCAL_DJ_MPV` to use another mpv program.

## Development

```sh
pnpm install
pnpm start
```

This runs the API server (`server/`, port 4300, with the two mpv decks) and the Vite dev server.
Vite sends `/api` requests to the API server.

## Desktop app

```sh
pnpm desktop
```

This builds the web page and `desktop/main.ts`, then opens the Electron window.
It uses the mpv on your PATH, like `pnpm serve`.

To make the downloads for your computer:

```sh
pnpm package:desktop
```

The files go in `release/`.

- `pnpm fetch:mpv` downloads a pinned mpv build for your computer into `vendor/mpv`, and checks its SHA-256.
- electron-builder copies `vendor/mpv` into the app. The packaged app uses that mpv.
- `.github/workflows/desktop.yml` makes the downloads for Linux, Windows, and Mac.
- To publish a release, push a tag like `v1.0.0`. The workflow makes a draft release with the downloads.

To use a newer mpv, change the URLs and the SHA-256 values in `desktop/fetch-mpv.ts`.

## Check your work

After a change, run these scripts in this order:

1. `pnpm lint`
2. `pnpm test`
3. `pnpm build`

`pnpm test` runs the server tests (`node --test`), then the browser tests.
The tests run real mpv processes with `--ao=null`, which plays in real time to no device.
The browser tests start a real API server with generated songs (`server/test/acceptance-server.ts`).

## Tooling

### Scoped CSS

[ember-scoped-css](https://github.com/auditboard/ember-scoped-css) scopes the CSS of each component to that component.
Put the CSS in a `<style scoped>` block in the template, or in a `.css` file next to the component.

### GitHub Actions

`.github/workflows/ci.yml` runs the tests and the lint checks on each pull request.

### Icons

[unplugin-icons](https://github.com/unplugin/unplugin-icons) gives each icon of an [Iconify icon set](https://icones.js.org/) as a component.
Add a set to the dev dependencies before you import from it, for example `@iconify-json/lucide`.

```gjs
import Check from "~icons/lucide/check";

<template><Check class="icon" aria-hidden="true" /></template>
```

### Routes

Each route has a folder in `app/routes/`, for example `app/routes/about/`:

- `+route`: the Route class, when the route loads data.
- `+template`: the template.
- `+controller`: the Controller, only for query params.

Components, helpers, and other files that only one route uses go in the same folder.

### Prettier

[Prettier](https://prettier.io/) formats the code.

- `pnpm format`: format the code.
- `pnpm lint:prettier`: check the format.

### TypeScript

This project uses TypeScript 7 and [ember-content-mapper](https://github.com/NullVoxPopuli/ember-content-mapper) to check types.

- `pnpm lint:types`: check the types.
- Imports of `.gts` and `.gjs` modules must include the extension.
- Editor setup: see [the editors section of ember-content-mapper](https://github.com/NullVoxPopuli/ember-content-mapper#editors).

## Screenshots

The images in `docs/` come from generated songs with made-up names, played with `--ao=null`.
If the page changes, take the screenshots again with the same kind of test library.
