import { existsSync } from "node:fs";
import { join } from "node:path";

import { app, BrowserWindow, dialog, shell } from "electron";

import { DEFAULT_DATA_DIRECTORY, DEFAULT_PORT, startServer } from "../server/start.ts";

useBundledMpv();

/**
 * Two copies would play over each other and write to the same state file.
 */
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  /**
   * Electron fires `ready` after the top-level code of this module ends, so a top-level await of it never ends.
   */
  void app.whenReady().then(run);
}

async function run() {
  /**
   * The packaged app keeps the web page outside of the asar archive, in `resources/dist`.
   */
  const distDirectory = app.isPackaged
    ? join(process.resourcesPath, "dist")
    : join(import.meta.dirname, "..", "dist");

  let server: Awaited<ReturnType<typeof startServer>>;

  try {
    server = await startServer({
      port: DEFAULT_PORT,
      data: DEFAULT_DATA_DIRECTORY,
      distDirectory,
    });
  } catch (error) {
    dialog.showErrorBox("local-dj could not start", explain(error));
    app.exit(1);

    return;
  }

  app.on("will-quit", () => server.close());
  app.on("window-all-closed", () => app.quit());

  const url = `http://localhost:${server.port}`;
  const window = new BrowserWindow({
    width: 1400,
    height: 900,
    title: "local-dj",
    autoHideMenuBar: true,
  });

  app.on("second-instance", () => {
    if (window.isMinimized()) window.restore();
    window.focus();
  });

  /**
   * The display window of the app opens in the app. Other links open in the browser.
   */
  window.webContents.setWindowOpenHandler(({ url: target }) => {
    if (target.startsWith(url)) {
      return { action: "allow", overrideBrowserWindowOptions: { autoHideMenuBar: true } };
    }

    void shell.openExternal(target);

    return { action: "deny" };
  });

  await window.loadURL(url);
}

function explain(error: unknown) {
  /**
   * The port is fixed, because a phone on the same Wi-Fi opens the app at that port.
   */
  if ((error as NodeJS.ErrnoException).code === "EADDRINUSE") {
    return `Another program uses port ${DEFAULT_PORT}. If local-dj runs in a terminal, stop it, then open local-dj again.`;
  }

  return error instanceof Error ? error.message : String(error);
}

/**
 * `desktop/fetch-mpv.ts` puts mpv in `vendor/mpv`, and electron-builder copies it to `resources/mpv`.
 * Without it, as in `pnpm desktop`, the server uses the mpv on the PATH.
 */
function useBundledMpv() {
  if (!app.isPackaged) return;

  const binary =
    {
      darwin: "mpv.app/Contents/MacOS/mpv",
      win32: "mpv.exe",
    }[process.platform as string] ?? "AppRun";
  const path = join(process.resourcesPath, "mpv", binary);

  if (!existsSync(path)) return;

  process.env.LOCAL_DJ_MPV = path;
  /**
   * The Linux mpv build asks in a pop-up to update itself, and waits for an answer.
   */
  process.env.DISABLE_AUTO_UPDATES = "1";
}
