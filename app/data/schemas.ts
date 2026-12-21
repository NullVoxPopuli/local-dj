import { withDefaults } from "@warp-drive/core/reactive";

import type { Type } from "@warp-drive/core/types/symbols";

export const TrackSchema = withDefaults({
  type: "track",
  fields: [
    { kind: "field", name: "title" },
    { kind: "field", name: "artist" },
    { kind: "field", name: "album" },
    { kind: "field", name: "duration" },
    { kind: "field", name: "bpm" },
    { kind: "field", name: "year" },
    { kind: "field", name: "comment" },
    { kind: "field", name: "hasArt" },
  ],
});

export interface Track {
  id: string;
  title: string;
  artist: string;
  album: string;
  /**
   * In seconds.
   */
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
  [Type]: "track";
}

export const LiveEntrySchema = withDefaults({
  type: "live-entry",
  fields: [
    { kind: "field", name: "position" },
    { kind: "field", name: "status" },
    { kind: "field", name: "error" },
    {
      kind: "belongsTo",
      name: "track",
      type: "track",
      options: { async: false, inverse: null, linksMode: true },
    },
  ],
});

/**
 * - queued: waits to play, and can move or be removed
 * - playing: the song in Now Playing
 * - played: done, and stays in place as the history of the set
 * - failed: mpv could not play the file, and it stays in place as a played song does
 */
export type LiveEntryStatus = "queued" | "playing" | "played" | "failed";

export interface LiveEntry {
  id: string;
  position: number;
  status: LiveEntryStatus;
  /**
   * Why a failed song did not play. `null` for other songs.
   */
  error: string | null;
  track: Track;
  [Type]: "live-entry";
}

export const LibraryFolderSchema = withDefaults({
  type: "library-folder",
  fields: [
    { kind: "field", name: "path" },
    { kind: "field", name: "trackCount" },
    { kind: "field", name: "scannedAt" },
    { kind: "field", name: "include" },
    { kind: "field", name: "exclude" },
  ],
});

export interface LibraryFolder {
  id: string;
  path: string;
  trackCount: number;
  scannedAt: string | null;
  /**
   * Glob patterns for paths inside the folder. With any, a song file must match one.
   */
  include: string[];
  /**
   * Glob patterns for paths inside the folder. A song file that matches one is left out.
   */
  exclude: string[];
  [Type]: "library-folder";
}

export const DeckSchema = withDefaults({
  type: "deck",
  fields: [
    { kind: "field", name: "position" },
    { kind: "field", name: "duration" },
    { kind: "field", name: "paused" },
    { kind: "field", name: "outputId" },
    { kind: "field", name: "volume" },
    { kind: "field", name: "gap" },
    { kind: "field", name: "gapLeft" },
    { kind: "field", name: "crashed" },
    {
      kind: "belongsTo",
      name: "track",
      type: "track",
      options: { async: false, inverse: null, linksMode: true },
    },
  ],
});

/**
 * An mpv player on the server. Preview and Live each have one.
 */
export interface Deck {
  id: "preview" | "live";
  /**
   * In seconds.
   */
  position: number;
  duration: number;
  paused: boolean;
  outputId: string;
  /**
   * 0 to 100.
   */
  volume: number;
  /**
   * Seconds of silence between two songs. Only Live uses it.
   */
  gap: number;
  /**
   * Seconds until the silence ends and the next song starts. 0 when there is no silence.
   */
  gapLeft: number;
  /**
   * mpv stopped by itself. The deck plays nothing until it restarts.
   */
  crashed: boolean;
  track: Track | null;
  [Type]: "deck";
}

export const OutputSchema = withDefaults({
  type: "output",
  fields: [{ kind: "field", name: "description" }],
});

/**
 * An audio device on the server, as mpv names it.
 */
export interface Output {
  id: string;
  description: string;
  [Type]: "output";
}

export const WaveformSchema = withDefaults({
  type: "waveform",
  fields: [
    { kind: "field", name: "peaks" },
    { kind: "field", name: "colors" },
  ],
});

/**
 * The shape of a song in 1000 slices, made on the server. The id is the track id.
 */
export interface Waveform {
  id: string;
  /**
   * The loudest sample of each slice, from 0 to 255.
   */
  peaks: number[];
  /**
   * `#rrggbb` for each slice: red for bass, green for mids, blue for highs.
   */
  colors: string[];
  [Type]: "waveform";
}

export const PlaylistSchema = withDefaults({
  type: "playlist",
  fields: [
    { kind: "field", name: "name" },
    { kind: "field", name: "path" },
    { kind: "field", name: "open" },
    { kind: "field", name: "missing" },
    {
      kind: "hasMany",
      name: "tracks",
      type: "track",
      options: { async: false, inverse: null, linksMode: true },
    },
  ],
});

/**
 * A playlist file that the DJ loaded, matched to songs in the library.
 */
export interface Playlist {
  id: string;
  name: string;
  /**
   * The file on the server, which local-dj reads again each time. `null` for an uploaded file.
   */
  path: string | null;
  /**
   * Whether its window is open.
   */
  open: boolean;
  /**
   * Entries with no song in the library, as the file names them.
   */
  missing: string[];
  tracks: Track[];
  [Type]: "playlist";
}
