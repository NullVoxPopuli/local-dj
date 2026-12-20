/**
 * The desktop app sets `LOCAL_DJ_MPV` to the mpv that it ships with.
 * `pnpm serve` uses the mpv on the PATH.
 */
export function mpv() {
  return process.env.LOCAL_DJ_MPV ?? "mpv";
}
