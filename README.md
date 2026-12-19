# local-dj

Preview and play the music on your computer for an event.

![local-dj with Now Playing at the top, Preview on the left, and Live on the right](docs/main.png)

local-dj has three parts:

- Preview (left): every song in your music folders. Listen to a song in your headphones before the room hears it.
- Live (right): the set list for the room, on the speakers.
- Now Playing (top): the song that the room hears now.

The music plays on the computer that runs local-dj, not in the web page.
The page is a remote control, so you can also run the set from a phone or a second computer.
When a song ends, the next song starts, also when no page is open.

## Features

### Your music

- Add the folders that have your music.
- Choose which files in a folder to use, for example only FLAC files.
- Scan a folder again to find new songs.
- local-dj shows the title, artist, album, year, BPM, comment, and album art of each song.
- It plays AAC, AIFF, FLAC, M4A, MP3, Ogg, Opus, WAV, and WebM files.

### Preview

- Search for a song. Sort the list by title, artist, album, year, BPM, or length.
- Show only songs in a BPM range or a length range.
- Show or hide columns, and change their widths. Open the folder of a song.
- Listen to a song in your headphones. Jump forward or back 10 seconds.
- Add a song to Live with one click.

![Search for a song, add it to Live, then move it up the list](docs/add-to-live.gif)

### Live

- Play, pause, and skip to the next song.
- Move songs up and down, play a song now, or remove it. A song that is in the list two times shows in red.
- Clear the list. The playing song stays.
- Add a silence between songs. A countdown shows when the next song starts.
- Save the set as a playlist file.

### Now Playing

- See the album art, title, artist, and time of the playing song.
- Click the color waveform to jump to a part of the song.
- See the time left in the song at the top of the page.

![Click the waveform to jump ahead, then go to the next song](docs/now-playing.gif)

### Playlists

- Open a playlist file (M3U) in its own window.
- Add all of its songs to Live, or show only its songs in Preview.
- See which songs of the playlist are not in your music folders.

### Speakers and screen

- Pick the speakers for Preview and for Live, and set the volume of each.
- Move and resize the parts of the page. local-dj keeps your layout.
- Show one part in full screen.
- Open a display window for a second screen. It shows the playing song and the songs that played before it.
- Use a light or a dark theme.

![The display window in the dark theme](docs/display.png)

## Install

local-dj needs these programs:

- [Node.js](https://nodejs.org) 24 or newer
- [pnpm](https://pnpm.io)
- [mpv](https://mpv.io), which plays the music. On Linux, run `sudo apt install mpv`. On a Mac, run `brew install mpv`.

Then, in the local-dj folder, run:

```sh
pnpm install
pnpm build
pnpm serve
```

Open http://localhost:4300, then add a music folder with **Library folders**.

## Contributing

To change local-dj, read [CONTRIBUTING.md](CONTRIBUTING.md).
