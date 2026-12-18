interface RequestError {
  message?: string;
  status?: number;
  content?: { errors?: { detail?: string }[] };
}

/**
 * `getPromiseState().error` wraps the rejection as `{ reason, original }`.
 */
function originalOf(error: unknown): RequestError | undefined {
  if (!error || typeof error !== "object") return undefined;

  return ("original" in error ? error.original : error) as RequestError | undefined;
}

/**
 * The server explains a refused change in the JSON:API `detail`, which reads better
 * than the request summary in a WarpDrive error message.
 */
export function messageOf(error: unknown, fallback = "Something went wrong.") {
  const original = originalOf(error);

  return original?.content?.errors?.[0]?.detail ?? original?.message ?? fallback;
}

export function statusOf(error: unknown) {
  return originalOf(error)?.status;
}
