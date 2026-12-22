import { createHash } from "node:crypto";
import { EventEmitter } from "node:events";
import { mkdir, readdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { basename, extname, join, matchesGlob, relative, resolve, sep } from "node:path";

import { parseFile } from "music-metadata";

import {
  indexTracks,
  matchEntries,
  parseM3U,
  type ResolvedPlaylist,
  type StoredPlaylist,
  type TrackIndex,
} from "./playlists.ts";

export interface Folder {
  id: string;
  path: string;
  scannedAt: string | null;
  /**
   * Glob patterns for paths inside the folder. With any, a file must match one.
   */
  include?: string[];
  /**
   * Glob patterns for paths inside the folder. A file that matches one is left out.
   */
  exclude?: string[];
}

export interface FolderFilters {
  include?: string[];
  exclude?: string[];
}

/**
 * Trimmed, without empty lines, so a form can send a pattern per line.
 */
function cleanPatterns(patterns: string[] | undefined) {
  return (patterns ?? []).map((pattern) => pattern.trim()).filter(Boolean);
}

/**
 * Case does not matter. A pattern with no "/" matches the file name in any subfolder,
 * so "*.flac" means every FLAC file.
 */
function matchesAny(path: string, patterns: string[]) {
  const lower = path.toLowerCase();
  const name = lower.slice(lower.lastIndexOf("/") + 1);

  return patterns.some((pattern) => {
    const glob = pattern.toLowerCase();

    return matchesGlob(glob.includes("/") ? lower : name, glob);
  });
}

/**
 * Whether the filters of the folder keep the file at `path`.
 */
export function keeps(folder: Folder, path: string) {
  const inside = relative(folder.path, path).split(sep).join("/");
  const include = folder.include ?? [];

  if (include.length > 0 && !matchesAny(inside, include)) return false;

  return !matchesAny(inside, folder.exclude ?? []);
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
  /**
   * The comment tags, one per line. Empty when the file has none.
   */
  comment: string;
  hasArt: boolean;
  size: number;
  mtimeMs: number;
  /**
   * Which version of `readTrack` read the tags, so a new field is read again from old scans.
   */
  tagVersion?: number;
}

/**
 * `failed`: mpv could not play the file. It stays in place, as a played song does.
 */
export type EntryStatus = "queued" | "playing" | "played" | "failed";

export interface LiveEntry {
  id: string;
  trackId: string;
  status: EntryStatus;
  /**
   * Why a failed song did not play, from mpv.
   */
  error?: string;
}

export interface TrackQuery {
  /**
   * Only these songs, in this order unless `sort` is given.
   */
  trackIds?: string[];
  q?: string;
  sort?: string;
  page?: number;
  /**
   * Inclusive. A song with no BPM tag is left out when either one is set.
   */
  minBpm?: number;
  maxBpm?: number;
  /**
   * Inclusive, in seconds.
   */
  minTime?: number;
  maxTime?: number;
}

/**
 * Whether `value` is within the bounds. A bound that is `undefined` does not limit.
 */
function within(value: number | null, min: number | undefined, max: number | undefined) {
  if (min === undefined && max === undefined) return true;
  if (value === null) return false;

  return (min === undefined || value >= min) && (max === undefined || value <= max);
}

interface SavedState {
  folders: Folder[];
  /**
   * Only in files from before the tracks moved to their own file.
   */
  tracks?: Track[];
  live: LiveEntry[];
  nextEntryId: number;
  /**
   * The mpv audio device of each deck.
   */
  outputs?: { preview?: string; live?: string };
  /**
   * The volume of each deck, 0 to 100.
   */
  volumes?: { preview?: number; live?: number };
  /**
   * Seconds of silence between two Live songs.
   */
  gap?: number;
  playlists?: StoredPlaylist[];
  nextPlaylistId?: number;
}

export const PAGE_SIZE = 50;

export const SORTABLE = ["title", "artist", "album", "year", "bpm", "duration"] as const;

const TAG_VERSION = 3;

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

/**
 * `undefined` when the file does not exist yet.
 */
async function readJSON<T>(file: string) {
  try {
    return JSON.parse(await readFile(file, "utf8")) as T;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;

    throw error;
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
    comment: "",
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
    track.comment = (common.comments ?? [])
      .map((comment) => comment.text?.trim())
      .filter(Boolean)
      .join("\n");
    track.hasArt = Boolean(common.picture?.length);
  } catch {
    /**
     * Files with broken tags still play, so they stay in the library with the file name as the title.
     */
  }

  return track;
}

/**
 * `key` is the same for two sort texts that sort the same way, such as "title" and " title ".
 */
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
  const key = keys.map(({ field, direction }) => (direction < 0 ? `-${field}` : field)).join(",");

  const compare = (a: Track, b: Track) => {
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

  return { key, compare };
}

/**
 * A DJ uses few sorts, and each order holds one reference per song.
 */
const KEPT_ORDERS = 8;

/**
 * The library folders, the tracks found in them, and the Live list.
 * Everything is kept in memory. The tracks are saved to `tracks.json` after a scan,
 * and everything else to `state.json` after each change, so a volume change
 * does not write the whole library again.
 *
 * `live` is emitted after each change to the Live list, so every open page can show it.
 */
export class Library extends EventEmitter<{ live: [] }> {
  #directory: string;
  #state: SavedState;
  #tracks = new Map<string, Track>();
  /**
   * All songs in each sort that a query asked for, by `compareBy` key.
   * Sorting 100,000 songs takes up to 250 ms, and filtering a sorted list keeps its order.
   */
  #orders = new Map<string, Track[]>();
  #index: TrackIndex | undefined;
  #liveVersion = 0;
  #saving: Promise<void> = Promise.resolve();

  private constructor(directory: string, state: SavedState, tracks: Track[]) {
    super();
    this.#directory = directory;
    this.#state = state;

    for (const track of tracks) {
      this.#tracks.set(track.id, track);
    }
  }

  static async open(dataDirectory: string) {
    await mkdir(dataDirectory, { recursive: true });

    const state = (await readJSON<SavedState>(join(dataDirectory, "state.json"))) ?? {
      folders: [],
      live: [],
      nextEntryId: 1,
    };
    const oldTracks = state.tracks;

    delete state.tracks;

    const library = new Library(
      dataDirectory,
      state,
      oldTracks ?? (await readJSON<Track[]>(join(dataDirectory, "tracks.json"))) ?? [],
    );

    /**
     * The tracks are written first, so a crash between the two writes loses nothing.
     */
    if (oldTracks) {
      await library.#saveTracks();
      await library.#save();
    }

    return library;
  }

  /**
   * Writes go one after another, and each write replaces the file in one step,
   * so a crash never leaves half a file.
   */
  #write(name: string, json: string) {
    const file = join(this.#directory, name);
    const temporary = `${file}.tmp`;

    this.#saving = this.#saving.then(async () => {
      await writeFile(temporary, json);
      await rename(temporary, file);
    });

    return this.#saving;
  }

  #save() {
    return this.#write("state.json", JSON.stringify(this.#state));
  }

  #saveTracks() {
    return this.#write("tracks.json", JSON.stringify(Array.from(this.#tracks.values())));
  }

  /**
   * The sorted lists and the playlist index are made again from the new tracks when they are needed.
   */
  #tracksChanged() {
    this.#orders.clear();
    this.#index = undefined;
  }

  /**
   * Drops the Live entries whose song left the library.
   */
  #dropMissingEntries() {
    const before = this.#state.live.length;

    this.#state.live = this.#state.live.filter((entry) => this.#tracks.has(entry.trackId));

    if (this.#state.live.length !== before) {
      this.#liveVersion++;
      this.emit("live");
    }
  }

  /**
   * Where cached waveforms go, next to the state file.
   */
  get waveformDirectory() {
    return join(this.#directory, "waveforms");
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

  async addFolder(path: string, filters: FolderFilters = {}) {
    const absolute = resolve(path.trim());
    const info = await stat(absolute).catch(() => undefined);

    if (!info?.isDirectory()) {
      throw new LibraryError(422, `"${absolute}" is not a folder on this computer.`);
    }

    if (this.#state.folders.some((folder) => folder.path === absolute)) {
      throw new LibraryError(409, `"${absolute}" is already in the library.`);
    }

    const folder: Folder = { id: idFor(absolute), path: absolute, scannedAt: null };

    this.#setFilters(folder, filters);

    this.#state.folders.push(folder);
    await this.scan(folder.id);

    return folder;
  }

  /**
   * A list that is not given stays as it is.
   */
  #setFilters(folder: Folder, { include, exclude }: FolderFilters) {
    if (include) folder.include = cleanPatterns(include);
    if (exclude) folder.exclude = cleanPatterns(exclude);
  }

  /**
   * The scan adds the songs that the new filters keep, and drops the others.
   */
  async setFilters(id: string, filters: FolderFilters) {
    const folder = this.folder(id);

    this.#setFilters(folder, filters);

    return this.scan(id);
  }

  async removeFolder(id: string) {
    const folder = this.folder(id);

    this.#state.folders = this.#state.folders.filter((candidate) => candidate !== folder);

    for (const track of this.#tracks.values()) {
      if (track.folderId === id) this.#tracks.delete(track.id);
    }

    this.#tracksChanged();
    this.#dropMissingEntries();
    await this.#saveTracks();
    await this.#save();
  }

  /**
   * Reads tags only from new or changed files, so a second scan of a large folder is fast.
   */
  async scan(id: string) {
    const folder = this.folder(id);
    const found = new Set<string>();

    for await (const path of audioFiles(folder.path)) {
      if (!keeps(folder, path)) continue;

      const trackId = idFor(path);
      const { size, mtimeMs } = await stat(path);
      const known = this.#tracks.get(trackId);

      found.add(trackId);

      if (known?.tagVersion === TAG_VERSION && known.size === size && known.mtimeMs === mtimeMs) {
        continue;
      }

      this.#tracks.set(trackId, await readTrack(folder.id, path, size, mtimeMs));
      this.#tracksChanged();
    }

    for (const track of this.#tracks.values()) {
      if (track.folderId === folder.id && !found.has(track.id)) this.#tracks.delete(track.id);
    }

    this.#tracksChanged();
    this.#dropMissingEntries();
    folder.scannedAt = new Date().toISOString();
    await this.#saveTracks();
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

  queryTracks({ q, sort, page = 1, trackIds, minBpm, maxBpm, minTime, maxTime }: TrackQuery) {
    const words = (q ?? "").toLowerCase().split(/\s+/).filter(Boolean);
    const order = compareBy(sort);
    const source = trackIds
      ? trackIds.map((id) => this.#tracks.get(id)).filter((track): track is Track => Boolean(track))
      : this.#sorted(order);
    const matches = source.filter((track) => {
      return (
        (words.length === 0 || words.every((word) => this.#searchText(track).includes(word))) &&
        within(track.bpm, minBpm, maxBpm) &&
        within(track.duration, minTime, maxTime)
      );
    });

    /**
     * A playlist keeps its own order until the DJ sorts it.
     */
    if (trackIds && sort) matches.sort(order.compare);

    const totalPages = Math.max(1, Math.ceil(matches.length / PAGE_SIZE));
    const current = Math.min(Math.max(1, Math.floor(page) || 1), totalPages);

    return {
      tracks: matches.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE),
      total: matches.length,
      totalPages,
      page: current,
    };
  }

  /**
   * A scan makes a new object for a changed song, so the text of an old one is never used again.
   */
  #searchTexts = new WeakMap<Track, string>();

  #searchText(track: Track) {
    let text = this.#searchTexts.get(track);

    if (text === undefined) {
      text = `${track.title} ${track.artist} ${track.album}`.toLowerCase();
      this.#searchTexts.set(track, text);
    }

    return text;
  }

  #sorted({ key, compare }: ReturnType<typeof compareBy>) {
    let tracks = this.#orders.get(key);

    if (!tracks) {
      tracks = Array.from(this.#tracks.values()).sort(compare);

      const oldest = this.#orders.keys().next();

      if (this.#orders.size >= KEPT_ORDERS && !oldest.done) this.#orders.delete(oldest.value);
    } else {
      this.#orders.delete(key);
    }

    /**
     * Last in the map is the most recent, so the first one is the one to drop.
     */
    this.#orders.set(key, tracks);

    return tracks;
  }

  get outputs() {
    return this.#state.outputs ?? {};
  }

  async setOutput(deck: "preview" | "live", outputId: string) {
    this.#state.outputs = Object.assign({}, this.#state.outputs, { [deck]: outputId });
    await this.#save();
  }

  get volumes() {
    return this.#state.volumes ?? {};
  }

  async setVolume(deck: "preview" | "live", volume: number) {
    this.#state.volumes = Object.assign({}, this.#state.volumes, { [deck]: volume });
    await this.#save();
  }

  get gap() {
    return this.#state.gap ?? 0;
  }

  async setGap(gap: number) {
    this.#state.gap = gap;
    await this.#save();
  }

  /**
   * The text of a playlist, or `undefined` when its file is gone.
   */
  async #playlistContent(playlist: StoredPlaylist) {
    if (playlist.path) {
      try {
        return await readFile(playlist.path, "utf8");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;

        throw error;
      }
    }

    if (playlist.content !== undefined) return playlist.content;

    /**
     * A playlist from before local-dj kept the text: its songs become a playlist of their paths.
     */
    return (playlist.trackIds ?? [])
      .map((id) => this.#tracks.get(id)?.path)
      .filter(Boolean)
      .join("\n");
  }

  #resolve(playlist: StoredPlaylist, content: string): ResolvedPlaylist {
    return Object.assign(
      { playlist },
      matchEntries(parseM3U(content), (this.#index ??= indexTracks(this.#tracks.values()))),
    );
  }

  /**
   * Every playlist, matched to the library as it is now.
   * Playlists whose file is gone are forgotten.
   */
  async playlists() {
    const resolved: ResolvedPlaylist[] = [];
    const kept: StoredPlaylist[] = [];

    for (const playlist of this.#state.playlists ?? []) {
      const content = await this.#playlistContent(playlist);

      if (content === undefined) continue;

      kept.push(playlist);
      resolved.push(this.#resolve(playlist, content));
    }

    if (kept.length !== (this.#state.playlists ?? []).length) {
      this.#state.playlists = kept;
      await this.#save();
    }

    return resolved;
  }

  async playlist(id: string) {
    const found = (await this.playlists()).find((resolved) => resolved.playlist.id === id);

    if (!found) throw new LibraryError(404, `No playlist with id "${id}". Its file may be gone.`);

    return found;
  }

  /**
   * From a file on this computer (`path`), or from the text of an uploaded file (`content`).
   * Loading a file again opens the playlist that it already is.
   */
  async addPlaylist({ path, name, content }: { path?: string; name?: string; content?: string }) {
    const absolute = path ? resolve(path) : undefined;
    /**
     * The same file again opens the playlist that local-dj knows, so a playlist is listed once.
     */
    const known = (this.#state.playlists ?? []).find((playlist) =>
      absolute
        ? playlist.path === absolute
        : playlist.path === undefined && playlist.content === content && playlist.name === name,
    );

    if (known) {
      known.open = true;
      await this.#save();

      return this.playlist(known.id);
    }

    const id = String(this.#state.nextPlaylistId ?? 1);
    const playlist: StoredPlaylist = {
      id,
      name:
        (name ?? (absolute ? basename(absolute).replace(/\.m3u8?$/i, "") : "")).trim() ||
        `Playlist ${id}`,
      open: true,
    };

    if (absolute) {
      playlist.path = absolute;
    } else {
      playlist.content = content ?? "";
    }

    const text = await this.#playlistContent(playlist);

    if (text === undefined)
      throw new LibraryError(422, `"${absolute}" is not a file on this computer.`);

    if (parseM3U(text).length === 0) {
      throw new LibraryError(422, "This file has no songs. local-dj reads M3U and M3U8 playlists.");
    }

    this.#state.nextPlaylistId = Number(id) + 1;
    this.#state.playlists = (this.#state.playlists ?? []).concat(playlist);
    await this.#save();

    return this.#resolve(playlist, text);
  }

  async setPlaylistOpen(id: string, open: boolean) {
    const { playlist } = await this.playlist(id);

    playlist.open = open;
    await this.#save();
  }

  async removePlaylist(id: string) {
    const { playlist } = await this.playlist(id);

    this.#state.playlists = (this.#state.playlists ?? []).filter(
      (candidate) => candidate !== playlist,
    );
    await this.#save();
  }

  get live() {
    return this.#state.live;
  }

  /**
   * Counts the changes to the Live list since the server started.
   */
  get liveVersion() {
    return this.#liveVersion;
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

  #newEntry(trackId: string): LiveEntry {
    this.track(trackId);

    return { id: String(this.#state.nextEntryId++), trackId, status: "queued" };
  }

  async addEntry(trackId: string, position?: number) {
    const list = this.#state.live;

    if (position !== undefined) this.#checkQueuedPosition(position, list.length + 1);

    const entry = this.#newEntry(trackId);

    list.splice(position ?? list.length, 0, entry);
    await this.#changedLive();

    return entry;
  }

  /**
   * Adds the songs to the end of the list, with one save and one `live` event.
   */
  async addEntries(trackIds: string[]) {
    const entries = trackIds.map((trackId) => this.#newEntry(trackId));

    this.#state.live = this.#state.live.concat(entries);

    await this.#changedLive();
  }

  #changedLive() {
    this.#liveVersion++;
    this.emit("live");

    return this.#save();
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
    await this.#changedLive();

    return entry;
  }

  async removeEntry(id: string) {
    const entry = this.entry(id);

    if (entry.status !== "queued") {
      throw new LibraryError(422, "A song that is playing or has played cannot be removed.");
    }

    this.#state.live = this.#state.live.filter((candidate) => candidate !== entry);
    await this.#changedLive();
  }

  /**
   * The playing song stays, so the music does not stop.
   */
  async clearEntries() {
    this.#state.live = this.#state.live.filter((entry) => entry.status === "playing");
    await this.#changedLive();
  }

  /**
   * The song that played before is done, and the new song moves up to play right after it.
   */
  async play(id: string) {
    const entry = this.entry(id);

    if (entry.status === "playing") return entry;

    if (entry.status === "played" || entry.status === "failed") {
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
    await this.#changedLive();

    return entry;
  }

  async finish(id: string) {
    const entry = this.entry(id);

    if (entry.status === "played" || entry.status === "failed") return entry;

    if (entry.status !== "playing") {
      throw new LibraryError(422, "Only the song that is playing can finish.");
    }

    entry.status = "played";
    await this.#changedLive();

    return entry;
  }

  async fail(id: string, error: string) {
    const entry = this.entry(id);

    if (entry.status !== "playing") {
      throw new LibraryError(422, "Only the song that is playing can fail.");
    }

    entry.status = "failed";
    entry.error = error;
    await this.#changedLive();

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
