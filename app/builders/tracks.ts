import { withReactiveResponse, withResponseType } from "@warp-drive/core/request";
import { SkipCache } from "@warp-drive/core/types/request";
import { buildQueryParams, filterEmpty } from "@warp-drive/utilities";

import type { Track, Waveform } from "#app/data/schemas.ts";

export type TracksQuery = {
  q?: string | undefined;
  sort?: string | undefined;
  page?: string | undefined;
  /**
   * A playlist id: only its songs, in its order unless sorted.
   */
  playlist?: string | undefined;
  minBpm?: string | undefined;
  maxBpm?: string | undefined;
  /**
   * In seconds.
   */
  minTime?: string | undefined;
  maxTime?: string | undefined;
};

export function queryTracks(query: TracksQuery) {
  const params = buildQueryParams(filterEmpty(query));

  return withReactiveResponse<Track[]>({
    url: params ? `/api/tracks?${params}` : "/api/tracks",
    method: "GET",
    op: "query",
    cacheOptions: { types: ["track"] },
  });
}

export function artURL(track: Track) {
  return track.hasArt ? `/api/tracks/${track.id}/art` : undefined;
}

/**
 * The server makes it on the first request, so the first one for a song can take a moment.
 * The store caches the response by its URL.
 */
export function findWaveform(track: Track) {
  return withReactiveResponse<Waveform>({
    url: `/api/tracks/${track.id}/waveform`,
    method: "GET",
  });
}

/**
 * The file manager opens on the computer that runs the server, with the song file selected.
 */
export function showOnDisk(track: Track) {
  return withResponseType<{ data: null }>({
    url: `/api/tracks/${track.id}/show-on-disk`,
    method: "POST",
    cacheOptions: { [SkipCache]: true },
  });
}
