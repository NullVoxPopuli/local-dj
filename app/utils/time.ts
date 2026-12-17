/**
 * 75 -> "1:15", 3725 -> "1:02:05"
 */
export function formatTime(seconds: number | undefined) {
  const total = Math.max(0, Math.floor(seconds ?? 0));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = String(total % 60).padStart(2, "0");

  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}` : `${minutes}:${rest}`;
}

/**
 * "3:30" -> 210, "4" -> 240 (minutes), "" -> "". `undefined` for text that is not a time.
 */
export function parseTime(text: string): number | "" | undefined {
  const value = text.trim();

  if (value === "") return "";

  const match = /^(\d+)(?::([0-5]\d))?$/.exec(value);

  if (!match) return undefined;

  return Number(match[1]) * 60 + Number(match[2] ?? 0);
}
