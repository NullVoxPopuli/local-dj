import { execFile } from "node:child_process";
import { dirname } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";

import dbus from "dbus-next";

const run = promisify(execFile);

/**
 * There is no file manager: tests, a server with no desktop, or `LOCAL_DJ_FILE_MANAGER=off`.
 */
export class NoFileManager extends Error {}

/**
 * GNOME Files, Dolphin, Nemo, Thunar and others take this call, and select the file.
 */
async function showItems(path: string) {
  const bus = dbus.sessionBus();

  try {
    await bus.call(
      new dbus.Message({
        destination: "org.freedesktop.FileManager1",
        path: "/org/freedesktop/FileManager1",
        interface: "org.freedesktop.FileManager1",
        member: "ShowItems",
        signature: "ass",
        body: [[pathToFileURL(path).href], ""],
      }),
    );
  } finally {
    bus.disconnect();
  }
}

async function tool(command: string, args: string[]) {
  try {
    await run(command, args);
  } catch (error) {
    if ((error as { code?: string }).code === "ENOENT") {
      throw new NoFileManager(`${command} is not installed.`);
    }

    throw error;
  }
}

/**
 * Opens the folder of the file in the file manager of the computer that runs the server,
 * with the file selected where the file manager can do that.
 */
export async function showInFileManager(path: string) {
  if (process.env.LOCAL_DJ_FILE_MANAGER === "off") {
    throw new NoFileManager("The file manager is off.");
  }

  if (process.platform === "darwin") return tool("open", ["-R", path]);

  if (process.platform === "win32") {
    /**
     * Explorer exits with 1 also when it opens the folder.
     */
    try {
      await run("explorer.exe", [`/select,${path}`]);
    } catch (error) {
      if ((error as { code?: number }).code !== 1) throw error;
    }

    return;
  }

  if (!process.env.DBUS_SESSION_BUS_ADDRESS) {
    throw new NoFileManager("There is no desktop session on the server.");
  }

  try {
    await showItems(path);
  } catch {
    /**
     * Without that service, the folder opens, but the file is not selected.
     */
    await tool("xdg-open", [dirname(path)]);
  }
}
