import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmod, mkdir, readdir, rename, rm, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";

/**
 * Downloads the mpv that the desktop app ships with, for this computer, into `vendor/mpv`.
 * electron-builder copies that folder into the app, and `desktop/main.ts` finds it there.
 *
 * Mac and Windows builds come from the mpv project.
 * mpv has no Linux build of its own, so Linux uses the AppImage of pkgforge-dev.
 */
const builds: Record<string, { url: string; sha256: string }> = {
  "darwin-arm64": {
    url: "https://github.com/mpv-player/mpv/releases/download/v0.42.0/mpv-v0.42.0-macos-15-arm.zip",
    sha256: "be1b8d2445e6880860869c080b8710dee189721f1fa4689840db6a2c10d7be69",
  },
  "darwin-x64": {
    url: "https://github.com/mpv-player/mpv/releases/download/v0.42.0/mpv-v0.42.0-macos-15-intel.zip",
    sha256: "2d2f34350ff844b6014c35f21ca142937275e19c0c673150a8564fcd2f3bfa14",
  },
  "win32-x64": {
    url: "https://github.com/mpv-player/mpv/releases/download/v0.42.0/mpv-v0.42.0-x86_64-pc-windows-msvc.zip",
    sha256: "8dd69cbab079086765fa5d873c09513b2834b85d146c1301718a757e8c0595ef",
  },
  "linux-x64": {
    url: "https://github.com/pkgforge-dev/mpv-AppImage/releases/download/v0.42.0%402026-12-11_1797008334/mpv-v0.42.0-anylinux-x86_64.AppImage",
    sha256: "837b501955a2717e58cdf1575b2e488badd0935f35abcfd98607d6b33df0cf36",
  },
  "linux-arm64": {
    url: "https://github.com/pkgforge-dev/mpv-AppImage/releases/download/v0.42.0%402026-12-11_1797008334/mpv-v0.42.0-anylinux-aarch64.AppImage",
    sha256: "8092eab51eac974ca9adf3754123e746f113521780021e02163037da6dd8b1dd",
  },
};

const target = `${process.platform}-${process.env.LOCAL_DJ_MPV_ARCH ?? process.arch}`;
const build = builds[target];

if (!build) {
  throw new Error(`There is no mpv build for ${target}. Known: ${Object.keys(builds).join(", ")}.`);
}

const vendor = join(import.meta.dirname, "..", "vendor");
const out = join(vendor, "mpv");
const download = join(vendor, "mpv-download");

console.info(`Downloading ${build.url}`);

const response = await fetch(build.url);

if (!response.ok) throw new Error(`Download failed: ${response.status} ${response.statusText}`);

const bytes = Buffer.from(await response.arrayBuffer());
const sha256 = createHash("sha256").update(bytes).digest("hex");

if (sha256 !== build.sha256) {
  throw new Error(`The SHA-256 of the download is ${sha256}, not ${build.sha256}.`);
}

await rm(out, { recursive: true, force: true });
await rm(download, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await mkdir(download, { recursive: true });

const file = join(download, basename(new URL(build.url).pathname));

await writeFile(file, bytes);

if (process.platform === "linux") {
  /**
   * Extracted, mpv starts without a FUSE mount for each song.
   * `desktop/main.ts` runs `vendor/mpv/AppRun`.
   */
  await chmod(file, 0o755);
  execFileSync(file, ["--appimage-extract"], { cwd: download, stdio: "ignore" });
  await rm(out, { recursive: true });
  await rename(join(download, "AppDir"), out);
} else if (process.platform === "win32") {
  /**
   * The tar of Windows is bsdtar, which also reads zip files.
   * The GNU tar of Git for Windows can come first on the PATH, and it cannot.
   */
  execFileSync(join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe"), [
    "-xf",
    file,
    "-C",
    out,
  ]);
} else {
  /**
   * The zip holds a tar.gz of mpv.app. The tar keeps the code signature of the app.
   */
  execFileSync("tar", ["-xf", file, "-C", download]);
  execFileSync("tar", ["-xzf", join(download, "mpv.tar.gz"), "-C", out]);
}

await rm(download, { recursive: true, force: true });

console.info(`mpv for ${target} is in ${out}: ${(await readdir(out)).join(", ")}`);
