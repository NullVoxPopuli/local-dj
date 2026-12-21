import { getOwner } from "@ember/owner";

import { useRecommendedStore } from "@warp-drive/core";
import { DefaultCachePolicy } from "@warp-drive/core/store";
import { JSONAPICache } from "@warp-drive/json-api";

import {
  DeckSchema,
  LibraryFolderSchema,
  LiveEntrySchema,
  OutputSchema,
  PlaylistSchema,
  TrackSchema,
  WaveformSchema,
} from "#app/data/schemas.ts";

import type { Store as BaseStore } from "@warp-drive/core";
import type { Handler, NextFn } from "@warp-drive/core/request";
import type { RequestKey } from "@warp-drive/core/types/identifier";
import type {
  ImmutableRequestInfo,
  RequestContext,
  ResponseInfo,
} from "@warp-drive/core/types/request";

const MUTATIONS = new Set(["createRecord", "updateRecord", "deleteRecord"]);

/**
 * The default policy refreshes lists only after a create.
 * Here a scan or a removal of a folder changes the list of tracks too,
 * so every successful change refreshes the lists of the types it names.
 */
class MutationCachePolicy extends DefaultCachePolicy {
  didRequest(
    request: ImmutableRequestInfo,
    response: Response | ResponseInfo | null,
    cacheKey: RequestKey | null,
    store: BaseStore,
  ) {
    super.didRequest(request, response, cacheKey, store);

    if (request.op && MUTATIONS.has(request.op)) {
      for (const type of request.cacheOptions?.types ?? []) {
        this.invalidateRequestsForType(type, store);
      }
    }
  }
}

const JSONAPIHeaders: Handler = {
  request<T>(context: RequestContext, next: NextFn<T>) {
    const headers = new Headers(context.request.headers);

    headers.set("Accept", "application/vnd.api+json");

    if (context.request.body) {
      headers.set("Content-Type", "application/vnd.api+json");
    }

    return next(Object.assign({}, context.request, { headers }));
  },
};

/**
 * The page shows the Live list from the event stream of the server.
 * Each response has the version of the Live list after the request, and the request
 * resolves when the event stream has brought that version, so the page shows the change.
 */
const LiveVersion: Handler = {
  async request<T>(context: RequestContext, next: NextFn<T>) {
    const result = await next(context.request);
    const version = result.response?.headers.get("X-Live-Version");
    const owner = context.request.store ? getOwner(context.request.store) : undefined;

    if (version && owner) {
      await owner.lookup("service:decks").liveVersionShown(Number(version));
    }

    return result.content;
  },
};

const policy = new MutationCachePolicy({
  apiCacheSoftExpires: 30_000,
  apiCacheHardExpires: 15 * 60_000,
});

const Store = useRecommendedStore({
  cache: JSONAPICache,
  policy,
  handlers: [LiveVersion, JSONAPIHeaders],
  schemas: [
    TrackSchema,
    LiveEntrySchema,
    LibraryFolderSchema,
    DeckSchema,
    OutputSchema,
    WaveformSchema,
    PlaylistSchema,
  ],
});

type Store = InstanceType<typeof Store>;

export default Store;

declare module "@ember/service" {
  interface Registry {
    store: Store;
  }
}
