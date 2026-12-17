import { cacheKeyFor } from "@warp-drive/core";
import { withReactiveResponse } from "@warp-drive/core/request";

import type { RequestInfo } from "@warp-drive/core/types/request";
import type { LibraryFolder } from "#app/data/schemas.ts";

/**
 * A change to the folders changes which tracks exist, and can drop Live entries of removed tracks.
 */
const types = ["library-folder", "track", "live-entry"];

export function queryLibraryFolders() {
  return withReactiveResponse<LibraryFolder[]>({
    url: "/api/library-folders",
    method: "GET",
    op: "query",
    cacheOptions: { types: ["library-folder"] },
  });
}

/**
 * The response comes after the scan of the folder.
 */
export function addLibraryFolder(path: string) {
  return withReactiveResponse<LibraryFolder>({
    url: "/api/library-folders",
    method: "POST",
    op: "createRecord",
    cacheOptions: { types },
    body: JSON.stringify({ data: { type: "library-folder", attributes: { path } } }),
  });
}

export function scanLibraryFolder(folder: LibraryFolder) {
  return withReactiveResponse<LibraryFolder>({
    url: `/api/library-folders/${folder.id}/scan`,
    method: "POST",
    op: "updateRecord",
    records: [cacheKeyFor(folder)],
    cacheOptions: { types },
  });
}

export function removeLibraryFolder(folder: LibraryFolder): RequestInfo {
  return {
    url: `/api/library-folders/${folder.id}`,
    method: "DELETE",
    op: "deleteRecord",
    records: [cacheKeyFor(folder)],
    cacheOptions: { types },
  };
}
