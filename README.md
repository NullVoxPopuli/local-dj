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

### Download the app

The app has everything that it needs, mpv included.

1. Go to the [releases page](https://github.com/NullVoxPopuli/local-dj/releases/latest).
2. Download the file for your computer. The Mac app needs macOS 15 or newer.
   - Mac with an Apple chip (M1 or newer): the `.dmg` file with `arm64` in its name.
   - Mac with an Intel chip: the other `.dmg` file.
   - Windows: the `.exe` file.
   - Linux: the `.AppImage` file, or the `.deb` file for Ubuntu and Debian.
3. Open the file, and install local-dj like other apps.
4. Open local-dj. The first time, click **Library folders** and add your music folder.

The app is not signed, so your computer asks before it opens the app the first time:

- Mac: open **System Settings**, then **Privacy & Security**. Find local-dj, and click **Open Anyway**.
- Windows: click **More info**, then **Run anyway**.
- Linux AppImage: right-click the file, open **Properties**, and allow it to run as a program.

Keep the app open. If you close it, the music stops.

### Install with a terminal

Use this way to change the code, or if there is no download for your computer. You do these steps one time.

#### 1. Open a terminal

A terminal is a window where you type commands.

- Mac: open the **Terminal** app.
- Windows: open the **Terminal** app.
- Linux: open the **Terminal** app.

#### 2. Install Node.js

Download Node.js 24 or newer from [nodejs.org](https://nodejs.org), then install it.

#### 3. Install pnpm

Type this in the terminal, then push Enter:

```sh
npm install --global pnpm
```

#### 4. Install mpv

mpv plays the music.

- Mac: install [Homebrew](https://brew.sh), then type `brew install mpv`.
- Windows: install mpv from [mpv.io](https://mpv.io/installation/).
- Linux: type `sudo apt install mpv`.

To check it, type `mpv --version`. If you see an error, the terminal cannot find mpv. Install it again.

#### 5. Download local-dj

1. Go to [github.com/NullVoxPopuli/local-dj](https://github.com/NullVoxPopuli/local-dj).
2. Click **Code**, then **Download ZIP**.
3. Unzip the file.

#### 6. Go to the local-dj folder in the terminal

Type `cd` and a space. Drag the local-dj folder into the terminal window. Push Enter.

#### 7. Set up local-dj

Type these commands, one at a time:

```sh
pnpm install
pnpm build
```

#### 8. Start local-dj

1. Open a terminal, and go to the local-dj folder (step 6 above).
2. Type `pnpm serve`.
3. Open http://localhost:4300 in your web browser.
4. The first time, click **Library folders** and add your music folder.

Keep the terminal open. If you close it, the music stops.

To stop local-dj, click the terminal and push Ctrl+C.

## Use a phone as the remote control

The phone and the computer must be on the same Wi-Fi.

1. Find the IP address of the computer that runs local-dj. It looks like `192.168.1.20`.
   - Mac: open **System Settings**, then **Wi-Fi**, then **Details**.
   - Windows: type `ipconfig` in a terminal. Find **IPv4 Address**.
   - Linux: type `hostname -I` in a terminal. Use the first address.
2. On the phone, open `http://` and that address, then `:4300`. For example: `http://192.168.1.20:4300`.

If the page does not open, the computer firewall can block it. Allow local-dj (the app) or Node.js (the terminal way) through the firewall.

## Use local-dj offline

local-dj is made for a computer that is not on the internet or on a shared network.
It has no password. Anyone who can reach the computer on port 4300 can control the music, add folders, and see the paths of your songs.

- Do not connect the computer to a public or shared Wi-Fi, such as the Wi-Fi of a venue.
- For a phone remote, make a network only for you: the hotspot of the phone or of the computer, or your own travel router.
- Close other browser tabs while local-dj runs. local-dj refuses requests from other web pages, but a page that tricks your browser into using another name for your computer can still read the library.

## Contributing

To change local-dj, read [CONTRIBUTING.md](CONTRIBUTING.md).
