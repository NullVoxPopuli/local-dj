import { cacheKeyFor } from "@warp-drive/core";
import { withReactiveResponse, withResponseType } from "@warp-drive/core/request";
import { SkipCache } from "@warp-drive/core/types/request";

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

/**
 * The response comes after the scan with the new filters.
 */
export function setLibraryFolderFilters(
  folder: LibraryFolder,
  filters: { include: string[]; exclude: string[] },
) {
  return withReactiveResponse<LibraryFolder>({
    url: `/api/library-folders/${folder.id}`,
    method: "PATCH",
    op: "updateRecord",
    records: [cacheKeyFor(folder)],
    cacheOptions: { types },
    body: JSON.stringify({ data: { type: "library-folder", id: folder.id, attributes: filters } }),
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

interface FolderDialogResult {
  meta: {
    /**
     * `null` when the user closes the dialog with no folder.
     */
    path: string | null;
  };
}

/**
 * Opens the folder dialog of the computer that runs the server.
 * The response comes when the user picks a folder or closes the dialog.
 */
export function openFolderDialog() {
  return withResponseType<FolderDialogResult>({
    url: "/api/folder-dialog",
    method: "POST",
    cacheOptions: { [SkipCache]: true },
  });
}
