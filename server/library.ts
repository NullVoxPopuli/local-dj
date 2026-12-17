import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { basename, dirname, extname, join, resolve } from "node:path";

import { parseFile } from "music-metadata";

import { matchEntries, parseM3U, type Playlist } from "./playlists.ts";

export interface Folder {
  id: string;
  path: string;
  scannedAt: string | null;
}

export interface Track {
  id: string;
  folderId: string;
  path: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  /**
   * From the tags. `null` when the file has no such tag.
   */
  bpm: number | null;
  year: number | null;
  hasArt: boolean;
  size: number;
  mtimeMs: number;
  /**
   * Which version of `readTrack` read the tags, so a new field is read again from old scans.
   */
  tagVersion?: number;
}

export type EntryStatus = "queued" | "playing" | "played";

export interface LiveEntry {
  id: string;
  trackId: string;
  status: EntryStatus;
}

export interface TrackQuery {
  q?: string;
  sort?: string;
  page?: number;
}

interface SavedState {
  folders: Folder[];
  tracks: Track[];
  live: LiveEntry[];
  nextEntryId: number;
  /**
   * The mpv audio device of each deck.
   */
  outputs?: { preview?: string; live?: string };
  playlists?: Playlist[];
  nextPlaylistId?: number;
}

export const PAGE_SIZE = 50;

export const SORTABLE = ["title", "artist", "album", "year", "bpm", "duration"] as const;

const TAG_VERSION = 2;

const AUDIO_EXTENSIONS = new Set([
  ".aac",
  ".aif",
  ".aiff",
  ".flac",
  ".m4a",
  ".mp3",
  ".oga",
  ".ogg",
  ".opus",
  ".wav",
  ".webm",
]);

/**
 * An error with the HTTP status that the API sends for it.
 */
export class LibraryError extends Error {
  status: 404 | 409 | 422;

  constructor(status: 404 | 409 | 422, message: string) {
    super(message);
    this.status = status;
  }
}

function idFor(value: string) {
  return createHash("sha1").update(value).digest("hex").slice(0, 16);
}

async function* audioFiles(directory: string): AsyncGenerator<string> {
  let entries;

  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch {
    /**
     * A folder that we cannot read (permissions, removed during the scan) has no tracks for us.
     */
    return;
  }

  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;

    const path = join(directory, entry.name);

    if (entry.isDirectory()) {
      yield* audioFiles(path);
    } else if (entry.isFile() && AUDIO_EXTENSIONS.has(extname(entry.name).toLowerCase())) {
      yield path;
    }
  }
}

async function readTrack(folderId: string, path: string, size: number, mtimeMs: number) {
  const fallbackTitle = basename(path, extname(path));
  const track: Track = {
    id: idFor(path),
    folderId,
    path,
    title: fallbackTitle,
    artist: "",
    album: "",
    duration: 0,
    bpm: null,
    year: null,
    hasArt: false,
    size,
    mtimeMs,
    tagVersion: TAG_VERSION,
  };

  try {
    const { common, format } = await parseFile(path, { duration: true });

    track.title = common.title || fallbackTitle;
    track.artist = common.artist ?? common.albumArtist ?? "";
    track.album = common.album ?? "";
    track.duration = format.duration ?? 0;
    track.bpm = common.bpm ? Math.round(common.bpm) : null;
    track.year = common.year ?? null;
    track.hasArt = Boolean(common.picture?.length);
  } catch {
    /**
     * Files with broken tags still play, so they stay in the library with the file name as the title.
     */
  }

  return track;
}

function compareBy(sort: string | undefined) {
  const keys = (sort ?? "")
    .split(",")
    .map((key) => key.trim())
    .filter(Boolean)
    .map((key) => {
      const descending = key.startsWith("-");
      const field = descending ? key.slice(1) : key;

      if (!(SORTABLE as readonly string[]).includes(field)) {
        throw new LibraryError(
          422,
          `Cannot sort by "${field}". Sort by one of: ${SORTABLE.join(", ")}.`,
        );
      }

      return { field: field as (typeof SORTABLE)[number], direction: descending ? -1 : 1 };
    });

  /**
   * Without a sort, tracks of one album stay together.
   */
  if (keys.length === 0) {
    keys.push(
      { field: "artist", direction: 1 },
      { field: "album", direction: 1 },
      { field: "title", direction: 1 },
    );
  }

  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

  return (a: Track, b: Track) => {
    for (const { field, direction } of keys) {
      const left = a[field];
      const right = b[field];

      /**
       * Songs without the tag go last in both directions, so a sort shows real values first.
       */
      if (left === null || right === null) {
        if (left === right) continue;

        return left === null ? 1 : -1;
      }

      const result =
        typeof left === "number" && typeof right === "number"
          ? left - right
          : collator.compare(String(left), String(right));

      if (result !== 0) return result * direction;
    }

    return 0;
  };
}

/**
 * The library folders, the tracks found in them, and the Live list.
 * Everything is kept in memory and saved to one JSON file in the data folder.
 */
export class Library {
  #file: string;
  #state: SavedState;
  #tracks = new Map<string, Track>();
  #saving: Promise<void> = Promise.resolve();

  private constructor(file: string, state: SavedState) {
    this.#file = file;
    this.#state = state;

    for (const track of state.tracks) {
      this.#tracks.set(track.id, track);
    }
  }

  static async open(dataDirectory: string) {
    await mkdir(dataDirectory, { recursive: true });

    const file = join(dataDirectory, "state.json");
    let state: SavedState = { folders: [], tracks: [], live: [], nextEntryId: 1 };

    try {
      state = JSON.parse(await readFile(file, "utf8")) as SavedState;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }

    return new Library(file, state);
  }

  /**
   * Writes go one after another, and each write replaces the file in one step,
   * so a crash never leaves half a file.
   */
  #save() {
    this.#state.tracks = Array.from(this.#tracks.values());

    const json = JSON.stringify(this.#state);
    const temporary = `${this.#file}.tmp`;

    this.#saving = this.#saving.then(async () => {
      await writeFile(temporary, json);
      await rename(temporary, this.#file);
    });

    return this.#saving;
  }

  /**
   * Where cached waveforms go, next to the state file.
   */
  get waveformDirectory() {
    return join(dirname(this.#file), "waveforms");
  }

  get folders() {
    return this.#state.folders;
  }

  folder(id: string) {
    const folder = this.#state.folders.find((candidate) => candidate.id === id);

    if (!folder) throw new LibraryError(404, `No library folder with id "${id}".`);

    return folder;
  }

  trackCount(folderId: string) {
    let count = 0;

    for (const track of this.#tracks.values()) {
      if (track.folderId === folderId) count++;
    }

    return count;
  }

  async addFolder(path: string) {
    const absolute = resolve(path.trim());
    const info = await stat(absolute).catch(() => undefined);

    if (!info?.isDirectory()) {
      throw new LibraryError(422, `"${absolute}" is not a folder on this computer.`);
    }

    if (this.#state.folders.some((folder) => folder.path === absolute)) {
      throw new LibraryError(409, `"${absolute}" is already in the library.`);
    }

    const folder: Folder = { id: idFor(absolute), path: absolute, scannedAt: null };

    this.#state.folders.push(folder);
    await this.scan(folder.id);

    return folder;
  }

  async removeFolder(id: string) {
    const folder = this.folder(id);

    this.#state.folders = this.#state.folders.filter((candidate) => candidate !== folder);

    for (const track of this.#tracks.values()) {
      if (track.folderId === id) this.#tracks.delete(track.id);
    }

    this.#state.live = this.#state.live.filter((entry) => this.#tracks.has(entry.trackId));
    await this.#save();
  }

  /**
   * Reads tags only from new or changed files, so a second scan of a large folder is fast.
   */
  async scan(id: string) {
    const folder = this.folder(id);
    const found = new Set<string>();

    for await (const path of audioFiles(folder.path)) {
      const trackId = idFor(path);
      const { size, mtimeMs } = await stat(path);
      const known = this.#tracks.get(trackId);

      found.add(trackId);

      if (known?.tagVersion === TAG_VERSION && known.size === size && known.mtimeMs === mtimeMs) {
        continue;
      }

      this.#tracks.set(trackId, await readTrack(folder.id, path, size, mtimeMs));
    }

    for (const track of this.#tracks.values()) {
      if (track.folderId === folder.id && !found.has(track.id)) this.#tracks.delete(track.id);
    }

    this.#state.live = this.#state.live.filter((entry) => this.#tracks.has(entry.trackId));
    folder.scannedAt = new Date().toISOString();
    await this.#save();

    return folder;
  }

  /**
   * Folders with tracks that an older version of local-dj read, which miss newer tag fields.
   */
  get outdatedFolders() {
    const ids = new Set<string>();

    for (const track of this.#tracks.values()) {
      if (track.tagVersion !== TAG_VERSION) ids.add(track.folderId);
    }

    return this.#state.folders.filter((folder) => ids.has(folder.id));
  }

  track(id: string) {
    const track = this.#tracks.get(id);

    if (!track) throw new LibraryError(404, `No track with id "${id}".`);

    return track;
  }

  findTrack(id: string) {
    return this.#tracks.get(id);
  }

  async artOf(id: string) {
    const track = this.track(id);

    if (!track.hasArt) return undefined;

    const { common } = await parseFile(track.path);

    return common.picture?.[0];
  }

  queryTracks({ q, sort, page = 1 }: TrackQuery) {
    const words = (q ?? "").toLowerCase().split(/\s+/).filter(Boolean);
    const matches = Array.from(this.#tracks.values()).filter((track) => {
      const text = `${track.title} ${track.artist} ${track.album}`.toLowerCase();

      return words.every((word) => text.includes(word));
    });

    matches.sort(compareBy(sort));

    const totalPages = Math.max(1, Math.ceil(matches.length / PAGE_SIZE));
    const current = Math.min(Math.max(1, Math.floor(page) || 1), totalPages);

    return {
      tracks: matches.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE),
      total: matches.length,
      totalPages,
      page: current,
    };
  }

  get outputs() {
    return this.#state.outputs ?? {};
  }

  async setOutput(deck: "preview" | "live", outputId: string) {
    this.#state.outputs = Object.assign({}, this.#state.outputs, { [deck]: outputId });
    await this.#save();
  }

  get playlists() {
    return this.#state.playlists ?? [];
  }

  playlist(id: string) {
    const playlist = this.playlists.find((candidate) => candidate.id === id);

    if (!playlist) throw new LibraryError(404, `No playlist with id "${id}".`);

    return playlist;
  }

  /**
   * The songs of a playlist that are still in the library, in playlist order.
   */
  playlistTracks(playlist: Playlist) {
    return playlist.trackIds
      .map((id) => this.#tracks.get(id))
      .filter((track): track is Track => Boolean(track));
  }

  async importPlaylist(name: string, content: string) {
    const entries = parseM3U(content);

    if (entries.length === 0) {
      throw new LibraryError(422, "This file has no songs. local-dj reads M3U and M3U8 playlists.");
    }

    const id = String(this.#state.nextPlaylistId ?? 1);
    const playlist: Playlist = Object.assign(
      { id, name: name.trim() || `Playlist ${id}` },
      matchEntries(entries, Array.from(this.#tracks.values())),
    );

    this.#state.nextPlaylistId = Number(id) + 1;
    this.#state.playlists = this.playlists.concat(playlist);
    await this.#save();

    return playlist;
  }

  async removePlaylist(id: string) {
    const playlist = this.playlist(id);

    this.#state.playlists = this.playlists.filter((candidate) => candidate !== playlist);
    await this.#save();
  }

  get live() {
    return this.#state.live;
  }

  entry(id: string) {
    const entry = this.#state.live.find((candidate) => candidate.id === id);

    if (!entry) throw new LibraryError(404, `No Live entry with id "${id}".`);

    return entry;
  }

  /**
   * The playing entry and the played entries stay at the top of the list, in the order they played.
   * Queued entries can move only among themselves, below them.
   */
  get #firstQueuedPosition() {
    return this.#state.live.filter((entry) => entry.status !== "queued").length;
  }

  #checkQueuedPosition(position: number, length: number) {
    const first = this.#firstQueuedPosition;

    if (!Number.isInteger(position) || position < first || position >= length) {
      throw new LibraryError(
        422,
        `Position ${position} is out of range. Queued songs go from position ${first} to ${length - 1}.`,
      );
    }
  }

  async addEntry(trackId: string, position?: number) {
    this.track(trackId);

    const entry: LiveEntry = { id: String(this.#state.nextEntryId++), trackId, status: "queued" };
    const list = this.#state.live;

    if (position === undefined) {
      list.push(entry);
    } else {
      this.#checkQueuedPosition(position, list.length + 1);
      list.splice(position, 0, entry);
    }

    await this.#save();

    return entry;
  }

  async moveEntry(id: string, position: number) {
    const entry = this.entry(id);
    const list = this.#state.live;

    if (entry.status !== "queued") {
      throw new LibraryError(422, "A song that is playing or has played cannot move.");
    }

    this.#checkQueuedPosition(position, list.length);
    list.splice(list.indexOf(entry), 1);
    list.splice(position, 0, entry);
    await this.#save();

    return entry;
  }

  async removeEntry(id: string) {
    const entry = this.entry(id);

    if (entry.status !== "queued") {
      throw new LibraryError(422, "A song that is playing or has played cannot be removed.");
    }

    this.#state.live = this.#state.live.filter((candidate) => candidate !== entry);
    await this.#save();
  }

  /**
   * The song that played before is done, and the new song moves up to play right after it.
   */
  async play(id: string) {
    const entry = this.entry(id);

    if (entry.status === "playing") return entry;

    if (entry.status === "played") {
      throw new LibraryError(
        422,
        "This song already played. Add it to the list again to play it again.",
      );
    }

    for (const other of this.#state.live) {
      if (other.status === "playing") other.status = "played";
    }

    const list = this.#state.live;

    list.splice(list.indexOf(entry), 1);
    list.splice(this.#firstQueuedPosition, 0, entry);
    entry.status = "playing";
    await this.#save();

    return entry;
  }

  async finish(id: string) {
    const entry = this.entry(id);

    if (entry.status === "played") return entry;

    if (entry.status !== "playing") {
      throw new LibraryError(422, "Only the song that is playing can finish.");
    }

    entry.status = "played";
    await this.#save();

    return entry;
  }

  async setStatus(id: string, status: unknown) {
    if (status === "playing") return this.play(id);
    if (status === "played") return this.finish(id);

    throw new LibraryError(
      422,
      `Status can change to "playing" or "played", not ${JSON.stringify(status)}.`,
    );
  }
}
