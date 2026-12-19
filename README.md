# local-dj

Preview and play local music for an event.

- Preview (left): every song in your library folders. Listen on one output device, for example headphones.
- Live (right): the set list for the room, on its own output device. The playing song and the songs that played before it stay in place.
- Now Playing (top): the Live song, with album art, time and position.

The server plays the music, not the browser.
The browser is a remote control, so a phone or a second computer can run the set too.
When a Live song ends, the server plays the next one, also with no browser open.

![local-dj with Now Playing at the top, Preview on the left, and Live on the right](docs/main.png)

## Features

### Library

- Add library folders with the system folder dialog, or type a path.
- Filter each folder with include and exclude glob patterns, for example `*.flac` or `Samples/**`.
- Scan a folder again to find new songs.
- local-dj reads the tags and album art of AAC, AIFF, FLAC, M4A, MP3, Ogg, Opus, WAV, and WebM files.

### Preview

- Search the songs, sort them by a column, and filter them by a BPM range and a time range.
- Show or hide columns, for example BPM, release year, and comment. Resize the columns.
- Listen to a song on the Preview output, with play, pause, stop, and 10-second skips.
- Show the file of a song on disk.
- Add a song to Live with one click.

![Search for a song, add it to Live, then move it up the list](docs/add-to-live.gif)

### Live

- Play, pause, and skip to the next song.
- Move songs up and down, play a song now, or remove it. A song that is already in the list shows in the danger color.
- Clear the list. The playing song stays.
- Set a silence between songs, with a countdown to the next song.
- Export the set as an M3U playlist.

### Now Playing

- The album art, title, artist, album, and playback times of the Live song.
- A color waveform that is also the seek bar.
- The header shows the time left in the Live song.

![Click the waveform to seek, then go to the next song](docs/now-playing.gif)

### Playlists

- Load an M3U playlist into its own window.
- Add all of its songs to Live, or use it as the source of the Preview list.
- See which songs of the playlist are not in the library.

### Output and layout

- Pick an audio device for Preview and for Live, and set the volume of each.
- Move and resize the tiles. Each browser keeps its layout.
- Show a tile in full screen.
- Open a display window for a second screen. It shows Now Playing and the songs that played.
- Use the light theme or the dark theme.

![The display window in the dark theme](docs/display.png)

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

## Tooling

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
