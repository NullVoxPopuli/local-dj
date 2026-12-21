import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";

import dbus from "dbus-next";

import { createApp } from "../api.ts";
import { Decks } from "../decks.ts";
import { Library } from "../library.ts";
import { writeWav } from "./wav.ts";

interface Resource {
  id: string;
  type: string;
  attributes: Record<string, unknown>;
  relationships?: Record<string, { data: { id: string } | null }>;
}

let root: string;
let musicFolder: string;
let app: ReturnType<typeof createApp>;
let decks: Decks;

interface Doc<Data> {
  data: Data;
  included: Resource[];
  meta: Record<string, unknown>;
  errors: { detail: string }[];
}

async function call<Data = Resource>(method: string, path: string, data?: unknown) {
  const response = await app.request(`/api${path}`, {
    method,
    headers: { "Content-Type": "application/vnd.api+json" },
    body: data === undefined ? undefined : JSON.stringify({ data }),
  });
  const text = await response.text();

  return { status: response.status, json: (text ? JSON.parse(text) : {}) as Doc<Data> };
}

/**
 * Setting a variable to `undefined` stores the text "undefined", so an unset one is deleted.
 */
function restoreEnv(name: string, value: string | undefined) {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}

async function waitFor(check: () => Promise<boolean>, what: string) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (await check()) return;
    await sleep(50);
  }

  assert.fail(`Timed out waiting for ${what}`);
}

async function deck(id: "preview" | "live") {
  const { json } = await call<Resource[]>("GET", "/decks");
  const found = json.data.find((candidate) => candidate.id === id);
  const trackId = found?.relationships?.track?.data?.id;
  const track = json.included.find((candidate) => candidate.id === trackId);

  return {
    title: track?.attributes.title,
    paused: found?.attributes.paused,
    position: Number(found?.attributes.position),
    gap: found?.attributes.gap,
    gapLeft: Number(found?.attributes.gapLeft),
    crashed: found?.attributes.crashed,
  };
}

async function liveOrder() {
  const { json } = await call<Resource[]>("GET", "/live-entries");

  return json.data.map((entry) => `${entry.id}:${String(entry.attributes.status)}`);
}

before(async () => {
  root = await mkdtemp(join(tmpdir(), "local-dj-test-"));
  musicFolder = join(root, "music");

  await writeWav(
    join(musicFolder, "a.wav"),
    { title: "Alpha", artist: "Zed", album: "One", bpm: 124, year: 2019, comment: "Peak time, 8A" },
    10,
  );
  await writeWav(
    join(musicFolder, "nested", "b.wav"),
    { title: "Bravo", artist: "Yan", album: "Two", bpm: 98, year: 2024 },
    20,
  );
  await writeWav(
    join(musicFolder, "c.wav"),
    { title: "Charlie", artist: "Xu", album: "Three", year: 2001 },
    30,
  );
  await writeWav(join(musicFolder, "untagged song.wav"), {}, 1);

  const library = await Library.open(join(root, "data"));

  decks = await Decks.start(library, { mpvArgs: ["--ao=null"] });
  app = createApp(library, decks);
});

after(async () => {
  decks.close();
  await rm(root, { recursive: true, force: true });
});

describe("library folders", () => {
  test("adding a folder scans it, also in subfolders", async () => {
    const { status, json } = await call("POST", "/library-folders", {
      type: "library-folder",
      attributes: { path: musicFolder },
    });

    assert.equal(status, 201);
    assert.equal(json.data.attributes.path, musicFolder);
    assert.equal(json.data.attributes.trackCount, 4);
  });

  test("a path that is not a folder is refused", async () => {
    const { status, json } = await call("POST", "/library-folders", {
      type: "library-folder",
      attributes: { path: join(root, "missing") },
    });

    assert.equal(status, 422);
    assert.match(json.errors[0]?.detail ?? "", /is not a folder/);
  });

  test("the same folder cannot be added twice", async () => {
    const { status } = await call("POST", "/library-folders", {
      type: "library-folder",
      attributes: { path: musicFolder },
    });

    assert.equal(status, 409);
  });
});

describe("folder dialog", () => {
  test("without a dialog on the server, the API says so", async () => {
    const { status, json } = await call("POST", "/folder-dialog");

    assert.equal(status, 501);
    assert.match(json.errors[0]?.detail ?? "", /dialog is off/);
  });
});

describe("requests from other sites", () => {
  test("are refused, so a web page cannot control the set", async () => {
    const response = await app.request("/api/decks/live/next", {
      method: "POST",
      headers: { "Sec-Fetch-Site": "cross-site" },
    });

    assert.equal(response.status, 403);
  });
});

describe("folder filters", () => {
  test("include and exclude globs pick the songs of a folder, and a change scans again", async () => {
    const folder = join(root, "filtered");

    await writeWav(join(folder, "keep.wav"), { title: "Keep" }, 1);
    await writeWav(join(folder, "Samples", "kick.wav"), { title: "Kick" }, 1);
    await writeWav(join(folder, "live", "set.WAV"), { title: "Set" }, 1);

    const titlesIn = async () =>
      (await call<Resource[]>("GET", "/tracks?sort=title&q=")).json.data
        .map((track) => track.attributes.title)
        .filter((title) => ["Keep", "Kick", "Set"].includes(title as string));

    const created = await call("POST", "/library-folders", {
      type: "library-folder",
      attributes: { path: folder, exclude: ["samples/**", " ", ""] },
    });

    assert.equal(created.status, 201);
    assert.deepEqual(
      created.json.data.attributes.exclude,
      ["samples/**"],
      "trimmed, no empty lines",
    );
    assert.deepEqual(await titlesIn(), ["Keep", "Set"], "case does not matter");

    const id = created.json.data.id;
    const patched = await call("PATCH", `/library-folders/${id}`, {
      type: "library-folder",
      attributes: { include: ["*.wav"], exclude: [] },
    });

    assert.equal(patched.status, 200);
    assert.deepEqual(
      await titlesIn(),
      ["Keep", "Kick", "Set"],
      "a pattern with no slash matches the file name in any folder",
    );

    await call("PATCH", `/library-folders/${id}`, {
      type: "library-folder",
      attributes: { include: ["live/*"] },
    });
    assert.deepEqual(await titlesIn(), ["Set"]);

    const refused = await call("PATCH", `/library-folders/${id}`, {
      type: "library-folder",
      attributes: { include: "*.wav" },
    });

    assert.equal(refused.status, 422);

    await call("DELETE", `/library-folders/${id}`);
  });
});

describe("show on disk", () => {
  test("without a file manager on the server, the API says so", async () => {
    const [track] = (await call<Resource[]>("GET", "/tracks?q=alpha")).json.data;
    const { status, json } = await call("POST", `/tracks/${track?.id}/show-on-disk`);

    assert.equal(status, 501);
    assert.match(json.errors[0]?.detail ?? "", /file manager is off/);
  });

  test("an unknown song is not found", async () => {
    const { status } = await call("POST", "/tracks/nope/show-on-disk");

    assert.equal(status, 404);
  });

  test(
    "on Linux, asks the file manager of the desktop to select the file",
    { skip: process.platform !== "linux" },
    async () => {
      const daemon = spawn("dbus-daemon", ["--session", "--nofork", "--print-address=1"]);
      const address = await new Promise<string>((resolve) =>
        daemon.stdout.once("data", (chunk: Buffer) => resolve(chunk.toString().trim())),
      );
      const bus = dbus.sessionBus({ busAddress: address });
      const shown: unknown[] = [];

      class FileManager extends dbus.interface.Interface {
        ShowItems(uris: string[], startupId: string) {
          shown.push([uris, startupId]);
        }
      }

      FileManager.configureMembers({
        methods: { ShowItems: { inSignature: "ass", outSignature: "" } },
      });
      bus.export("/org/freedesktop/FileManager1", new FileManager("org.freedesktop.FileManager1"));
      await bus.requestName("org.freedesktop.FileManager1", 0);

      const env = {
        bus: process.env.DBUS_SESSION_BUS_ADDRESS,
        off: process.env.LOCAL_DJ_FILE_MANAGER,
      };

      process.env.DBUS_SESSION_BUS_ADDRESS = address;
      delete process.env.LOCAL_DJ_FILE_MANAGER;

      try {
        const [track] = (await call<Resource[]>("GET", "/tracks?q=alpha")).json.data;
        const { status } = await call("POST", `/tracks/${track?.id}/show-on-disk`);

        assert.equal(status, 200);
        assert.deepEqual(shown, [[[pathToFileURL(join(musicFolder, "a.wav")).href], ""]]);
      } finally {
        restoreEnv("DBUS_SESSION_BUS_ADDRESS", env.bus);
        restoreEnv("LOCAL_DJ_FILE_MANAGER", env.off);
        bus.disconnect();
        daemon.kill();
      }
    },
  );
});

describe("tracks", () => {
  test("reads tags, and uses the file name when there are none", async () => {
    const { json } = await call<Resource[]>("GET", "/tracks?sort=title");
    const tracks = json.data;

    assert.deepEqual(
      tracks.map((track) => [
        track.attributes.title,
        track.attributes.artist,
        track.attributes.album,
      ]),
      [
        ["Alpha", "Zed", "One"],
        ["Bravo", "Yan", "Two"],
        ["Charlie", "Xu", "Three"],
        ["untagged song", "", ""],
      ],
    );
    assert.equal(Math.round(tracks[1]?.attributes.duration as number), 20);
    assert.deepEqual(json.meta, { total: 4, totalPages: 1, page: 1 });
  });

  test("sorts by several fields, descending with a minus", async () => {
    const { json } = await call<Resource[]>("GET", "/tracks?sort=-duration,title");

    assert.deepEqual(
      json.data.map((track) => track.attributes.title),
      ["Charlie", "Bravo", "Alpha", "untagged song"],
    );
  });

  test("reads BPM and year from the tags", async () => {
    const { json } = await call<Resource[]>("GET", "/tracks?sort=title");

    assert.deepEqual(
      json.data.map((track) => [
        track.attributes.title,
        track.attributes.bpm,
        track.attributes.year,
      ]),
      [
        ["Alpha", 124, 2019],
        ["Bravo", 98, 2024],
        ["Charlie", null, 2001],
        ["untagged song", null, null],
      ],
    );
  });

  test("reads the comment tag", async () => {
    const { json } = await call<Resource[]>("GET", "/tracks?sort=title");

    assert.deepEqual(
      json.data.map((track) => [track.attributes.title, track.attributes.comment]),
      [
        ["Alpha", "Peak time, 8A"],
        ["Bravo", ""],
        ["Charlie", ""],
        ["untagged song", ""],
      ],
    );
  });

  test("sorts by BPM, with songs without a BPM last in both directions", async () => {
    const titles = async (sort: string) =>
      (await call<Resource[]>("GET", `/tracks?sort=${sort},title`)).json.data.map(
        (track) => track.attributes.title,
      );

    assert.deepEqual(await titles("bpm"), ["Bravo", "Alpha", "Charlie", "untagged song"]);
    assert.deepEqual(await titles("-bpm"), ["Alpha", "Bravo", "Charlie", "untagged song"]);
    assert.deepEqual(await titles("-year"), ["Bravo", "Alpha", "Charlie", "untagged song"]);
  });

  test("filters by a BPM range and a time range, with both ends included", async () => {
    const titles = async (filters: string) =>
      (await call<Resource[]>("GET", `/tracks?sort=title&${filters}`)).json.data.map(
        (track) => track.attributes.title,
      );

    assert.deepEqual(await titles("minBpm=100"), ["Alpha"]);
    assert.deepEqual(await titles("minBpm=98&maxBpm=124"), ["Alpha", "Bravo"]);
    assert.deepEqual(await titles("maxBpm=100"), ["Bravo"], "songs with no BPM are left out");
    assert.deepEqual(await titles("minTime=10&maxTime=20"), ["Alpha", "Bravo"]);
    assert.deepEqual(await titles("maxTime=5"), ["untagged song"]);
    assert.deepEqual(
      await titles("minBpm=&maxTime=abc"),
      ["Alpha", "Bravo", "Charlie", "untagged song"],
      "empty or bad values do not limit",
    );
  });

  test("the songs are saved apart from the settings and the Live list", async () => {
    const state = JSON.parse(await readFile(join(root, "data", "state.json"), "utf8")) as object;
    const tracks = JSON.parse(
      await readFile(join(root, "data", "tracks.json"), "utf8"),
    ) as object[];

    assert.equal("tracks" in state, false);
    assert.equal(tracks.length, 4);
  });

  test("songs from an older scan are read again for the new tag fields", async () => {
    const oldData = join(root, "old-data");
    /**
     * Older versions kept the songs in state.json.
     */
    const saved = Object.assign(
      JSON.parse(await readFile(join(root, "data", "state.json"), "utf8")) as object,
      {
        tracks: JSON.parse(await readFile(join(root, "data", "tracks.json"), "utf8")) as Record<
          string,
          unknown
        >[],
      },
    );

    for (const track of saved.tracks) {
      delete track.tagVersion;
      delete track.bpm;
      delete track.year;
      delete track.comment;
    }

    await mkdir(oldData, { recursive: true });
    await writeFile(join(oldData, "state.json"), JSON.stringify(saved));

    const library = await Library.open(oldData);
    const [folder] = library.outdatedFolders;

    assert.equal(library.outdatedFolders.length, 1);
    assert.equal(
      "tracks" in (JSON.parse(await readFile(join(oldData, "state.json"), "utf8")) as object),
      false,
      "the songs move to tracks.json",
    );

    await library.scan(folder?.id ?? "");

    assert.equal(library.outdatedFolders.length, 0);
    assert.equal(library.queryTracks({ q: "alpha" }).tracks[0]?.bpm, 124);
    assert.equal(library.queryTracks({ q: "alpha" }).tracks[0]?.comment, "Peak time, 8A");
  });

  test("filters by words in title, artist and album", async () => {
    const { json } = await call<Resource[]>("GET", "/tracks?q=two%20yan");

    assert.deepEqual(
      json.data.map((track) => track.attributes.title),
      ["Bravo"],
    );
  });

  test("serves a color waveform for a track", async () => {
    const tracks = (await call<Resource[]>("GET", "/tracks?q=alpha")).json.data;
    const { status, json } = await call("GET", `/tracks/${tracks[0]?.id}/waveform`);

    assert.equal(status, 200);
    assert.equal(json.data.type, "waveform");
    assert.equal((json.data.attributes.peaks as number[]).length, 1000);
  });

  test("refuses an unknown sort field", async () => {
    const { status } = await call<Resource[]>("GET", "/tracks?sort=path");

    assert.equal(status, 422);
  });

  test("a scan updates the sorted lists that a query asked for before", async () => {
    const folderId = (await call<Resource[]>("GET", "/library-folders")).json.data[0]?.id;
    const titles = async (query: string) =>
      (await call<Resource[]>("GET", `/tracks${query}`)).json.data.map((track) =>
        String(track.attributes.title),
      );

    const before = { title: await titles("?sort=title"), artist: await titles("") };
    const added = join(musicFolder, "aardvark.wav");

    await writeWav(added, { title: "Aardvark", artist: "Zz Top" }, 1);
    await call("POST", `/library-folders/${folderId}/scan`);

    assert.deepEqual(await titles("?sort=title"), ["Aardvark"].concat(before.title));
    assert.deepEqual(await titles(""), before.artist.concat("Aardvark"));

    await unlink(added);
    await call("POST", `/library-folders/${folderId}/scan`);

    assert.deepEqual(await titles("?sort=title"), before.title);
    assert.deepEqual(await titles(""), before.artist);
  });

  test("a second scan drops removed files", async () => {
    const folders = (await call<Resource[]>("GET", "/library-folders")).json.data;

    await unlink(join(musicFolder, "untagged song.wav"));

    const { json } = await call("POST", `/library-folders/${folders[0]?.id}/scan`);

    assert.equal(json.data.attributes.trackCount, 3);
  });
});

describe("live entries", () => {
  let ids: Record<"Alpha" | "Bravo" | "Charlie", string>;

  before(async () => {
    const tracks = (await call<Resource[]>("GET", "/tracks?sort=title")).json.data;

    ids = { Alpha: "", Bravo: "", Charlie: "" };

    for (const track of tracks) {
      const { json } = await call("POST", "/live-entries", {
        type: "live-entry",
        relationships: { track: { data: { type: "track", id: track.id } } },
      });

      ids[track.attributes.title as keyof typeof ids] = json.data.id;
    }
  });

  test("entries include their track", async () => {
    const { json } = await call<Resource[]>("GET", "/live-entries");

    assert.equal(json.data.length, 3);
    assert.deepEqual(json.included.map((track) => track.attributes.title).sort(), [
      "Alpha",
      "Bravo",
      "Charlie",
    ]);
  });

  test("playing a song moves it to the top, and it can no longer move", async () => {
    const charlie = ids.Charlie;

    await call("PATCH", `/live-entries/${charlie}`, {
      type: "live-entry",
      attributes: { status: "playing" },
    });

    assert.deepEqual(await liveOrder(), [
      `${charlie}:playing`,
      `${ids.Alpha}:queued`,
      `${ids.Bravo}:queued`,
    ]);

    const move = await call("PATCH", `/live-entries/${charlie}`, {
      type: "live-entry",
      attributes: { position: 2 },
    });

    assert.equal(move.status, 422);

    const remove = await call("DELETE", `/live-entries/${charlie}`);

    assert.equal(remove.status, 422);
  });

  test("queued songs cannot move above the playing song", async () => {
    const { status } = await call("PATCH", `/live-entries/${ids.Bravo}`, {
      type: "live-entry",
      attributes: { position: 0 },
    });

    assert.equal(status, 422);

    await call("PATCH", `/live-entries/${ids.Bravo}`, {
      type: "live-entry",
      attributes: { position: 1 },
    });

    assert.deepEqual(await liveOrder(), [
      `${ids.Charlie}:playing`,
      `${ids.Bravo}:queued`,
      `${ids.Alpha}:queued`,
    ]);
  });

  test("the next song marks the one before it as played", async () => {
    await call("PATCH", `/live-entries/${ids.Alpha}`, {
      type: "live-entry",
      attributes: { status: "playing" },
    });

    assert.deepEqual(await liveOrder(), [
      `${ids.Charlie}:played`,
      `${ids.Alpha}:playing`,
      `${ids.Bravo}:queued`,
    ]);

    const replay = await call("PATCH", `/live-entries/${ids.Charlie}`, {
      type: "live-entry",
      attributes: { status: "playing" },
    });

    assert.equal(replay.status, 422);
  });

  test("a queued song can be removed", async () => {
    const { status } = await call("DELETE", `/live-entries/${ids.Bravo}`);

    assert.equal(status, 204);
    assert.deepEqual(await liveOrder(), [`${ids.Charlie}:played`, `${ids.Alpha}:playing`]);
  });

  test("the list exports as an M3U playlist in set order", async () => {
    const response = await app.request("/api/live-entries/playlist.m3u8");
    const lines = (await response.text()).trim().split("\n");

    assert.equal(response.headers.get("content-type"), "audio/x-mpegurl; charset=utf-8");
    assert.match(
      response.headers.get("content-disposition") ?? "",
      /^attachment; filename="local-dj-set-.*\.m3u8"$/,
    );
    assert.deepEqual(lines, [
      "#EXTM3U",
      "#PLAYLIST:local-dj set",
      "#EXTINF:30,Xu - Charlie",
      join(musicFolder, "c.wav"),
      "#EXTINF:10,Zed - Alpha",
      join(musicFolder, "a.wav"),
    ]);
  });

  test("the list is saved", async () => {
    const reopened = createApp(await Library.open(join(root, "data")), decks);
    const response = await reopened.request("/api/live-entries");
    const json = (await response.json()) as { data: Resource[] };

    assert.deepEqual(
      json.data.map((entry) => entry.attributes.status),
      ["played", "playing"],
    );
  });
});

describe("decks", () => {
  async function trackId(title: string) {
    const { json } = await call<Resource[]>("GET", `/tracks?q=${title}`);

    return json.data[0]?.id;
  }

  test("Live plays the playing entry on the server", async () => {
    await waitFor(async () => (await deck("live")).position > 0.2, "Live to play");

    const live = await deck("live");

    assert.equal(live.title, "Alpha");
    assert.equal(live.paused, false);
  });

  test("Preview plays another song at the same time", async () => {
    const { json } = await call("PATCH", "/decks/preview", {
      type: "deck",
      id: "preview",
      relationships: { track: { data: { type: "track", id: await trackId("bravo") } } },
    });

    assert.equal(json.data.attributes.paused, false);
    await waitFor(async () => (await deck("preview")).position > 0.2, "Preview to play");
    assert.equal((await deck("preview")).title, "Bravo");
    assert.equal((await deck("live")).title, "Alpha");
    assert.equal((await deck("live")).paused, false);
  });

  test("Live cannot load a song that is not in the Live list", async () => {
    const { status } = await call("PATCH", "/decks/live", {
      type: "deck",
      id: "live",
      relationships: { track: { data: { type: "track", id: await trackId("bravo") } } },
    });

    assert.equal(status, 422);
  });

  test("a deck pauses and seeks", async () => {
    await call("PATCH", "/decks/preview", {
      type: "deck",
      id: "preview",
      attributes: { paused: true },
    });
    await call("PATCH", "/decks/preview", {
      type: "deck",
      id: "preview",
      attributes: { position: 12 },
    });

    const preview = await deck("preview");

    assert.equal(preview.paused, true);
    assert.equal(Math.round(preview.position), 12);
  });

  test("each deck has its own volume, from 0 to 100, and keeps it after a restart", async () => {
    const live = await call("PATCH", "/decks/live", {
      type: "deck",
      id: "live",
      attributes: { volume: 40 },
    });

    assert.equal(live.json.data.attributes.volume, 40);

    const preview = await call("PATCH", "/decks/preview", {
      type: "deck",
      id: "preview",
      attributes: { volume: 150 },
    });

    assert.equal(preview.json.data.attributes.volume, 100, "more than 100 distorts");

    const restarted = await Decks.start(await Library.open(join(root, "data")), {
      mpvArgs: ["--ao=null"],
    });

    try {
      /**
       * mpv reports each observed property once at the start. A volume that mpv did not take
       * would replace the saved one in the state.
       */
      await restarted.live.setPaused(true);
      assert.equal(restarted.live.state.volume, 40);
      assert.equal(restarted.preview.state.volume, 100);
    } finally {
      restarted.close();
      await call("PATCH", "/decks/live", { type: "deck", id: "live", attributes: { volume: 100 } });
    }
  });

  test("Preview stops and unloads its song", async () => {
    const { json } = await call("PATCH", "/decks/preview", {
      type: "deck",
      id: "preview",
      relationships: { track: { data: null } },
    });

    assert.equal(json.data.relationships?.track?.data, null);
    assert.equal((await deck("preview")).title, undefined);
  });

  test("when a Live song ends, the server plays the next queued song", async () => {
    const { json } = await call("POST", "/live-entries", {
      type: "live-entry",
      relationships: { track: { data: { type: "track", id: await trackId("bravo") } } },
    });

    await call("PATCH", "/decks/live", { type: "deck", id: "live", attributes: { position: 9.5 } });
    await waitFor(async () => (await deck("live")).title === "Bravo", "Bravo to play");

    const order = await liveOrder();

    assert.deepEqual(order.slice(-2), [
      `${order.at(-2)?.split(":")[0]}:played`,
      `${json.data.id}:playing`,
    ]);
  });

  async function queue(title: string) {
    await call("POST", "/live-entries", {
      type: "live-entry",
      relationships: { track: { data: { type: "track", id: await trackId(title) } } },
    });
  }

  function setGap(gap: number) {
    return call("PATCH", "/decks/live", { type: "deck", id: "live", attributes: { gap } });
  }

  test("with a gap, Live is silent between songs, then plays the next song", async () => {
    await queue("charlie");

    const { json } = await setGap(1);

    assert.equal(json.data.attributes.gap, 1);

    await call("PATCH", "/decks/live", {
      type: "deck",
      id: "live",
      attributes: { position: 19.5 },
    });
    await waitFor(async () => (await deck("live")).gapLeft > 0, "the silence");

    const silent = await deck("live");

    assert.equal(silent.title, undefined, "no song plays during the silence");
    assert.ok(silent.gapLeft <= 1);
    assert.ok(
      (await liveOrder()).every((entry) => !entry.endsWith(":playing")),
      "the song that ended is marked as played",
    );

    await waitFor(async () => (await deck("live")).title === "Charlie", "Charlie to play");
    assert.equal((await deck("live")).gapLeft, 0);
  });

  test("the gap is kept after a restart, and only Live has one", async () => {
    const restarted = await Decks.start(await Library.open(join(root, "data")), {
      mpvArgs: ["--ao=null"],
    });

    try {
      assert.equal(restarted.live.state.gap, 1);
    } finally {
      restarted.close();
    }

    const { status } = await call("PATCH", "/decks/preview", {
      type: "deck",
      id: "preview",
      attributes: { gap: 5 },
    });

    assert.equal(status, 422);
  });

  test("Next during the silence plays the next song at once", async () => {
    await queue("alpha");
    await setGap(60);
    await call("PATCH", "/decks/live", {
      type: "deck",
      id: "live",
      attributes: { position: 29.5 },
    });
    await waitFor(async () => (await deck("live")).gapLeft > 0, "the silence");

    const { json } = await call("POST", "/decks/live/next");

    assert.equal(json.data.attributes.gapLeft, 0);
    assert.equal((await deck("live")).title, "Alpha");
    await setGap(0);
  });

  test("clearing Live removes every song but the playing one, which keeps playing", async () => {
    await queue("bravo");

    const playing = (await liveOrder()).filter((entry) => entry.endsWith(":playing"));

    assert.ok((await liveOrder()).length > 2);

    const { status } = await call("DELETE", "/live-entries");

    assert.equal(status, 200);
    assert.deepEqual(await liveOrder(), playing);
    assert.equal((await deck("live")).title, "Alpha");
  });

  test("next with nothing queued stops Live and marks the song as played", async () => {
    const { json } = await call("POST", "/decks/live/next");

    assert.equal(json.data.relationships?.track?.data, null);
    assert.ok((await liveOrder()).every((entry) => entry.endsWith(":played")));
  });

  test("a song that mpv cannot play is marked as failed with the reason, and the set goes on after the gap", async () => {
    const folder = join(root, "broken-music");

    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, "broken.wav"), "this is not audio");

    const added = await call("POST", "/library-folders", {
      type: "library-folder",
      attributes: { path: folder },
    });

    await setGap(1);
    await call("DELETE", "/live-entries");
    await queue("broken");
    await queue("bravo");

    const broken = (await call<Resource[]>("GET", "/live-entries")).json.data.find(
      (entry) => entry.attributes.status === "queued",
    );

    await call("PATCH", `/live-entries/${broken?.id}`, {
      type: "live-entry",
      attributes: { status: "playing" },
    });
    await waitFor(async () => (await deck("live")).gapLeft > 0, "the silence");

    const failed = (await call<Resource[]>("GET", "/live-entries")).json.data.find(
      (entry) => entry.id === broken?.id,
    );

    assert.equal(failed?.attributes.status, "failed");
    assert.equal(failed?.attributes.error, "Could not play: unrecognized file format.");

    await waitFor(async () => (await deck("live")).title === "Bravo", "Bravo to play");

    await setGap(0);
    await call("DELETE", `/library-folders/${added.json.data.id}`);
  });

  test("after a restart, a song that cannot play is marked as failed, and the next song waits", async () => {
    const data = join(root, "restart-data");
    const folder = join(root, "restart-music");

    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, "broken.wav"), "this is not audio");
    await writeWav(join(folder, "next.wav"), { title: "Next" }, 5);

    const library = await Library.open(data);

    await library.addFolder(folder);

    const [broken, next] = library.queryTracks({ sort: "title" }).tracks;
    const playing = await library.addEntry(broken?.id ?? "");
    const queued = await library.addEntry(next?.id ?? "");

    await library.play(playing.id);

    const restarted = await Decks.start(library, { mpvArgs: ["--ao=null"] });

    try {
      await waitFor(
        () => Promise.resolve(library.entry(playing.id).status === "failed"),
        "the failure",
      );
      await sleep(300);

      assert.equal(library.entry(queued.id).status, "queued");
      assert.equal(restarted.live.state.trackId, null, "Live plays nothing by itself");
    } finally {
      restarted.close();
    }
  });

  test("outputs are the audio devices that mpv sees", async () => {
    const { json } = await call<Resource[]>("GET", "/outputs");

    assert.ok(json.data.some((output) => output.id === "auto"));
  });

  test("the event stream starts with the state of both decks", async () => {
    const response = await app.request("/api/events");
    const reader = (response.body as ReadableStream<Uint8Array> | null)?.getReader();
    let text = "";

    while (reader && (text.match(/event: deck/g) ?? []).length < 2) {
      const { value } = await reader.read();

      text += new TextDecoder().decode(value);
    }

    await reader?.cancel();
    assert.match(text, /"id":"preview"/);
    assert.match(text, /"id":"live"/);
  });

  test("when mpv stops, the deck says so, and a restart plays its song again where it was", async () => {
    await call("PATCH", "/decks/preview", {
      type: "deck",
      id: "preview",
      attributes: { paused: false },
      relationships: { track: { data: { type: "track", id: await trackId("Charlie") } } },
    });
    await waitFor(async () => (await deck("preview")).position > 0.1, "Preview to play");
    await call("PATCH", "/decks/preview", {
      type: "deck",
      id: "preview",
      attributes: { position: 12 },
    });

    process.kill(decks.preview.pid ?? 0, "SIGKILL");
    await waitFor(async () => (await deck("preview")).crashed === true, "the crash");

    const paused = await call("PATCH", "/decks/preview", {
      type: "deck",
      id: "preview",
      attributes: { paused: true },
    });

    assert.equal(paused.status, 503, "a change fails at once while mpv is gone");

    const { status } = await call("POST", "/decks/preview/restart");
    const preview = await deck("preview");

    assert.equal(status, 200);
    assert.equal(preview.crashed, false);
    assert.equal(preview.title, "Charlie");
    assert.equal(preview.paused, false);
    assert.ok(preview.position >= 12, `at ${preview.position}, not at the start`);

    await call("PATCH", "/decks/preview", {
      type: "deck",
      id: "preview",
      relationships: { track: { data: null } },
    });
  });

  test("the event stream tells each page when another page changes the Live list", async () => {
    const response = await app.request("/api/events");
    const reader = (response.body as ReadableStream<Uint8Array> | null)?.getReader();
    const { json } = await call("POST", "/live-entries", {
      type: "live-entry",
      relationships: { track: { data: { type: "track", id: await trackId("Bravo") } } },
    });
    let text = "";

    while (reader && !text.includes("event: live-entries")) {
      const { value } = await reader.read();

      text += new TextDecoder().decode(value);
    }

    await reader?.cancel();
    await call("DELETE", `/live-entries/${json.data.id}`);
    assert.match(text, /event: live-entries/);
  });
});

describe("playlists", () => {
  test("an M3U playlist matches songs by path, by the end of the path, and by its #EXTINF label", async () => {
    const content = [
      "#EXTM3U",
      "#EXTINF:10,Zed - Alpha",
      join(musicFolder, "a.wav"),
      "#EXTINF:20,Yan - Bravo",
      "C:\\Users\\dj\\Music\\nested\\b.wav",
      "#EXTINF:30,Xu - Charlie",
      "https://example.com/stream/charlie.mp3",
      "#EXTINF:99,Nobody - Not Here",
      "/elsewhere/not-here.flac",
    ].join("\r\n");

    const { status, json } = await call("POST", "/playlists", {
      type: "playlist",
      attributes: { name: "Friday set", content },
    });

    assert.equal(status, 201);
    assert.equal(json.data.attributes.name, "Friday set");
    assert.deepEqual(json.data.attributes.missing, ["Nobody - Not Here"]);
    assert.deepEqual(
      json.included.map((track) => track.attributes.title),
      ["Alpha", "Bravo", "Charlie"],
    );

    const again = await call("POST", "/playlists", {
      type: "playlist",
      attributes: { name: "Friday set", content },
    });
    const list = await call<Resource[]>("GET", "/playlists");

    assert.equal(again.json.data.id, json.data.id, "the same file again is the same playlist");
    assert.equal(list.json.data.length, 1);
  });

  test("a file with no songs is refused", async () => {
    const { status } = await call("POST", "/playlists", {
      type: "playlist",
      attributes: { name: "empty", content: "#EXTM3U\n" },
    });

    assert.equal(status, 422);
  });

  test("a playlist goes to the end of Live, in its order", async () => {
    const [playlist] = (await call<Resource[]>("GET", "/playlists")).json.data;
    const before = (await liveOrder()).length;

    await call("POST", `/playlists/${playlist?.id}/live`);

    const { json } = await call<Resource[]>("GET", "/live-entries");
    const titles = json.data.slice(before).map((entry) => {
      const trackId = entry.relationships?.track?.data?.id;

      return json.included.find((track) => track.id === trackId)?.attributes.title;
    });

    assert.deepEqual(titles, ["Alpha", "Bravo", "Charlie"]);
  });

  test("a playlist file is read again each time, and forgotten when it is gone", async () => {
    const file = join(root, "warm-up.m3u8");

    await writeFile(file, ["#EXTM3U", join(musicFolder, "c.wav")].join("\n"));

    const { json } = await call("POST", "/playlists", {
      type: "playlist",
      attributes: { path: file },
    });
    const id = json.data.id;

    assert.equal(json.data.attributes.name, "warm-up");
    assert.equal(json.data.attributes.path, file);
    assert.equal(json.data.attributes.open, true);

    const again = await call("POST", "/playlists", {
      type: "playlist",
      attributes: { path: file },
    });

    assert.equal(again.json.data.id, id, "the same file is the same playlist");

    await writeFile(
      file,
      ["#EXTM3U", join(musicFolder, "c.wav"), join(musicFolder, "a.wav")].join("\n"),
    );

    const titles = async () =>
      (await call<Resource[]>("GET", `/tracks?playlist=${id}`)).json.data.map(
        (track) => track.attributes.title,
      );

    assert.deepEqual(await titles(), ["Charlie", "Alpha"], "playlist order, with the edit");
    assert.deepEqual(
      (await call<Resource[]>("GET", `/tracks?playlist=${id}&sort=title`)).json.data.map(
        (track) => track.attributes.title,
      ),
      ["Alpha", "Charlie"],
      "a sort still sorts",
    );

    await call("PATCH", `/playlists/${id}`, { type: "playlist", attributes: { open: false } });
    assert.equal(
      (await call<Resource[]>("GET", "/playlists")).json.data.find((playlist) => playlist.id === id)
        ?.attributes.open,
      false,
      "a closed window keeps the playlist",
    );

    await unlink(file);

    assert.equal(
      (await call<Resource[]>("GET", "/playlists")).json.data.some(
        (playlist) => playlist.id === id,
      ),
      false,
    );
    assert.equal((await call("GET", `/tracks?playlist=${id}`)).status, 404);
  });

  test("a playlist can be removed", async () => {
    const playlists = (await call<Resource[]>("GET", "/playlists")).json.data;

    for (const playlist of playlists) {
      assert.equal((await call("DELETE", `/playlists/${playlist.id}`)).status, 204);
    }

    assert.equal((await call<Resource[]>("GET", "/playlists")).json.data.length, 0);
  });
});
