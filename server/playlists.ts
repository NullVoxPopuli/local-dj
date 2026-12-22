import type { Track } from "./library.ts";

/**
 * A playlist that the DJ loaded. With a `path`, the file is read again each time,
 * so edits show up, and the playlist goes away when the file does.
 * Without one, it came from a browser upload, and `content` keeps the text.
 */
export interface StoredPlaylist {
  id: string;
  name: string;
  path?: string;
  content?: string;
  /**
   * Whether its window is open.
   */
  open?: boolean;
  /**
   * From before playlists kept their text. Turned into `content` when the library opens.
   */
  trackIds?: string[];
}

export interface ResolvedPlaylist {
  playlist: StoredPlaylist;
  trackIds: string[];
  /**
   * Entries with no song in the library, as the playlist names them.
   */
  missing: string[];
}

interface PlaylistEntry {
  path: string;
  /**
   * From `#EXTINF:<seconds>,<label>`, often "Artist - Title".
   */
  label: string | undefined;
}

/**
 * Reads M3U and M3U8: one path or URL per line, with optional `#EXTINF` lines before them.
 * Other `#` lines are comments or extensions that local-dj does not need.
 */
export function parseM3U(content: string): PlaylistEntry[] {
  const entries: PlaylistEntry[] = [];
  let label: string | undefined;

  for (const raw of content.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const line = raw.trim();

    if (!line) continue;

    if (line.startsWith("#")) {
      const extinf = /^#EXTINF:[^,]*,(.*)$/i.exec(line);

      if (extinf) label = extinf[1]?.trim();

      continue;
    }

    entries.push({ path: line, label });
    label = undefined;
  }

  return entries;
}

function pathParts(path: string) {
  let plain = path;

  if (/^file:\/\//i.test(plain)) {
    try {
      plain = decodeURIComponent(new URL(plain).pathname);
    } catch {
      /**
       * A broken URL still has a usable path after the scheme.
       */
      plain = plain.replace(/^file:\/\//i, "");
    }
  }

  return plain
    .replaceAll("\\", "/")
    .split("/")
    .filter((part) => part && part !== "." && part !== "..")
    .map((part) => part.toLowerCase());
}

/**
 * How many path parts, from the file name back, two paths share.
 */
function sharedTail(a: string[], b: string[]) {
  let count = 0;

  while (
    count < a.length &&
    count < b.length &&
    a[a.length - 1 - count] === b[b.length - 1 - count]
  ) {
    count++;
  }

  return count;
}

function normalized(text: string) {
  return text.toLowerCase().replace(/\s+/g, " ").trim();
}

export interface TrackIndex {
  byPath: Map<string, Track>;
  /**
   * By lowercase file name, because a match by the end of the path needs at least the file name.
   */
  byName: Map<string, { track: Track; parts: string[] }[]>;
  byLabel: Map<string, Track>;
}

/**
 * Built once for each version of the library, because a library can have 100,000 songs
 * and every request for a playlist matches its entries.
 */
export function indexTracks(tracks: Iterable<Track>): TrackIndex {
  const byPath = new Map<string, Track>();
  const byName = new Map<string, { track: Track; parts: string[] }[]>();
  const byLabel = new Map<string, Track>();

  for (const track of tracks) {
    const parts = pathParts(track.path);
    const name = parts.at(-1) ?? "";
    const title = normalized(track.title);

    byPath.set(track.path, track);

    const sameName = byName.get(name);

    if (sameName) {
      sameName.push({ track, parts });
    } else {
      byName.set(name, [{ track, parts }]);
    }

    byLabel.set(normalized(track.artist ? `${track.artist} - ${track.title}` : track.title), track);
    byLabel.set(title, byLabel.get(title) ?? track);
  }

  return { byPath, byName, byLabel };
}

/**
 * Finds the library song for each playlist entry:
 * 1. the same path,
 * 2. the longest shared end of the path (at least the file name), for playlists from another computer
 *    or with paths relative to the playlist,
 * 3. "Artist - Title" or "Title" from `#EXTINF`.
 */
export function matchEntries(entries: PlaylistEntry[], { byPath, byName, byLabel }: TrackIndex) {
  const trackIds: string[] = [];
  const missing: string[] = [];

  for (const entry of entries) {
    let found = byPath.get(entry.path);

    if (!found) {
      const parts = pathParts(entry.path);
      let best = 0;

      for (const candidate of byName.get(parts.at(-1) ?? "") ?? []) {
        const shared = sharedTail(parts, candidate.parts);

        if (shared > best) {
          best = shared;
          found = candidate.track;
        }
      }
    }

    if (!found && entry.label) found = byLabel.get(normalized(entry.label));

    if (found) {
      trackIds.push(found.id);
    } else {
      missing.push(entry.label ?? entry.path);
    }
  }

  return { trackIds, missing };
}
