import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import dbus from "dbus-next";

const run = promisify(execFile);

type Kind = "folder" | "playlist";

const TITLES: Record<Kind, string> = {
  folder: "Choose a music folder",
  playlist: "Choose a playlist",
};

/**
 * There is no dialog: tests, a server with no desktop, or `LOCAL_DJ_FOLDER_DIALOG=off`.
 */
export class NoFolderDialog extends Error {}

interface PortalResponse {
  code: number;
  uris: string[];
}

/**
 * The XDG Desktop Portal shows the desktop's own file dialog (GNOME, KDE, COSMIC, and others),
 * also for apps outside a sandbox.
 */
async function portal(kind: Kind): Promise<string | null> {
  const bus = dbus.sessionBus() as dbus.MessageBus & { name: string | null };

  try {
    /**
     * The request path names this connection, and the bus gives the name in its first reply.
     */
    await bus.call(
      new dbus.Message({
        destination: "org.freedesktop.DBus",
        path: "/org/freedesktop/DBus",
        interface: "org.freedesktop.DBus",
        member: "GetId",
      }),
    );

    const token = `local_dj_${randomBytes(6).toString("hex")}`;
    const sender = (bus.name ?? "").replace(/^:/, "").replaceAll(".", "_");
    const requestPath = `/org/freedesktop/portal/desktop/request/${sender}/${token}`;

    /**
     * The portal answers with a signal on the request object,
     * so listen before the call, or a fast answer is lost.
     */
    const response = new Promise<PortalResponse>((resolve) => {
      bus.on("message", (message: dbus.Message) => {
        if (message.path !== requestPath || message.member !== "Response") return;

        const [code, results] = message.body as [number, Record<string, dbus.Variant>];
        const uris = results.uris?.value as string[] | undefined;

        resolve({ code, uris: uris ?? [] });
      });
    });

    await bus.call(
      new dbus.Message({
        destination: "org.freedesktop.DBus",
        path: "/org/freedesktop/DBus",
        interface: "org.freedesktop.DBus",
        member: "AddMatch",
        signature: "s",
        body: [`type='signal',interface='org.freedesktop.portal.Request',path='${requestPath}'`],
      }),
    );

    await bus.call(
      new dbus.Message({
        destination: "org.freedesktop.portal.Desktop",
        path: "/org/freedesktop/portal/desktop",
        interface: "org.freedesktop.portal.FileChooser",
        member: "OpenFile",
        signature: "ssa{sv}",
        body: [
          "",
          TITLES[kind],
          kind === "folder"
            ? {
                handle_token: new dbus.Variant("s", token),
                directory: new dbus.Variant("b", true),
                modal: new dbus.Variant("b", true),
              }
            : {
                handle_token: new dbus.Variant("s", token),
                modal: new dbus.Variant("b", true),
                /**
                 * One filter: a name and its patterns, where 0 means a glob pattern.
                 */
                filters: new dbus.Variant("a(sa(us))", [
                  [
                    "Playlists",
                    [
                      [0, "*.m3u"],
                      [0, "*.m3u8"],
                    ],
                  ],
                ]),
              },
        ],
      }),
    );

    const { code, uris } = await response;
    const [uri] = uris;

    return code === 0 && uri ? fileURLToPath(uri) : null;
  } finally {
    bus.disconnect();
  }
}

/**
 * Exit code 1 from these tools means the user closed the dialog.
 */
async function tool(command: string, args: string[]) {
  try {
    const { stdout } = await run(command, args);

    return stdout.trim() || null;
  } catch (error) {
    const { code } = error as { code?: string | number };

    if (code === "ENOENT") throw new NoFolderDialog(`${command} is not installed.`);
    if (code === 1) return null;

    throw error;
  }
}

/**
 * Shows a dialog on the computer that runs the server, and waits for the user.
 * Returns the absolute path, or `null` when the user cancels.
 */
async function choose(kind: Kind): Promise<string | null> {
  const title = TITLES[kind];

  if (process.env.LOCAL_DJ_FOLDER_DIALOG === "off") {
    throw new NoFolderDialog("The file dialog is off.");
  }

  if (process.platform === "darwin") {
    return tool("osascript", [
      "-e",
      kind === "folder"
        ? `POSIX path of (choose folder with prompt "${title}")`
        : `POSIX path of (choose file with prompt "${title}")`,
    ]);
  }

  if (process.platform === "win32") {
    const dialog =
      kind === "folder"
        ? [
            "$dialog = New-Object System.Windows.Forms.FolderBrowserDialog",
            `$dialog.Description = '${title}'`,
            "if ($dialog.ShowDialog() -eq 'OK') { $dialog.SelectedPath } else { exit 1 }",
          ]
        : [
            "$dialog = New-Object System.Windows.Forms.OpenFileDialog",
            `$dialog.Title = '${title}'`,
            "$dialog.Filter = 'Playlists|*.m3u;*.m3u8'",
            "if ($dialog.ShowDialog() -eq 'OK') { $dialog.FileName } else { exit 1 }",
          ];

    return tool("powershell.exe", [
      "-NoProfile",
      "-Command",
      ["Add-Type -AssemblyName System.Windows.Forms"].concat(dialog).join("; "),
    ]);
  }

  if (!process.env.DBUS_SESSION_BUS_ADDRESS) {
    throw new NoFolderDialog("There is no desktop session on the server.");
  }

  try {
    return await portal(kind);
  } catch (error) {
    if (error instanceof NoFolderDialog) throw error;

    /**
     * Desktops without the portal often have one of these.
     */
    try {
      return await tool(
        "zenity",
        kind === "folder"
          ? ["--file-selection", "--directory", `--title=${title}`]
          : ["--file-selection", "--file-filter=Playlists | *.m3u *.m3u8", `--title=${title}`],
      );
    } catch (zenityError) {
      if (!(zenityError instanceof NoFolderDialog)) throw zenityError;

      return tool(
        "kdialog",
        kind === "folder"
          ? ["--getexistingdirectory", ".", "--title", title]
          : ["--getopenfilename", ".", "*.m3u *.m3u8|Playlists", "--title", title],
      );
    }
  }
}

export const chooseFolder = () => choose("folder");

export const choosePlaylistFile = () => choose("playlist");
