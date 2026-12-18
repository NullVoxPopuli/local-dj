# local-dj

Preview and play local music for an event.

- Preview (left): every song in your library folders. Listen on one output device, for example headphones.
- Live (right): the set list for the room, on its own output device. The playing song and the songs that played before it stay in place.
- Now Playing (top): the Live song, with album art, time and position.

The server plays the music, not the browser.
The browser is a remote control, so a phone or a second computer can run the set too.
When a Live song ends, the server plays the next one, also with no browser open.

## Use it

local-dj plays audio with [mpv](https://mpv.io). Install it first, for example `sudo apt install mpv` or `brew install mpv`.

```sh
pnpm install
pnpm build
pnpm serve
```

Open http://localhost:4300, then add a folder with **Library folders**.

local-dj keeps its data in `~/.local/share/local-dj/state.json`.
Set `LOCAL_DJ_DATA` to use another folder, and `PORT` for another port.

Preview and Live each run their own mpv process, so each can play to its own audio device at the same time.

## Development

```sh
pnpm start
```

This runs the API server (`server/`, port 4300, with the two mpv decks) and the Vite dev server.
Vite sends `/api` requests to the API server.

```sh
pnpm test
```

This runs the server tests (`node --test`), then the browser tests.
The tests run real mpv processes with `--ao=null`, which plays in real time to no device. The browser tests start a real API server with generated songs (`server/test/acceptance-server.ts`).

## Features & Tooling

### Styling

#### Scoped CSS

[ember-scoped-css](https://github.com/auditboard/ember-scoped-css) scopes the CSS of each component to that component.
Put the CSS in a `<style scoped>` block in the template, or in a `.css` file next to the component.

### GitHub Actions

Continuous Integration (CI) is configured under `.github/workflows/ci.yml` for automated testing and linting.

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

Code formatting is managed with [Prettier](https://prettier.io/).

- `pnpm format` - Format code
- `pnpm lint:prettier` - Check code formatting

### TypeScript

This project uses TypeScript 7 and [ember-content-mapper](https://github.com/NullVoxPopuli/ember-content-mapper) for static type checking.

- `pnpm lint:types` - Typecheck code with TypeScript
- Imports of `.gts` and `.gjs` modules must include the extension
- Editor setup: see [ember-content-mapper's editors section](https://github.com/NullVoxPopuli/ember-content-mapper#editors)
