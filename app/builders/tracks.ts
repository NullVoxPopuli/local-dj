import { withReactiveResponse } from "@warp-drive/core/request";
import { buildQueryParams, filterEmpty } from "@warp-drive/utilities";

import type { Track } from "#app/data/schemas.ts";

export type TracksQuery = {
  q?: string | undefined;
  sort?: string | undefined;
  page?: string | undefined;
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

export function audioURL(track: Track) {
  return `/api/tracks/${track.id}/audio`;
}

export function artURL(track: Track) {
  return track.hasArt ? `/api/tracks/${track.id}/art` : undefined;
}
