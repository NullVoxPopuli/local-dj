import {
  click,
  currentURL,
  fillIn,
  focus,
  select,
  triggerEvent,
  triggerKeyEvent,
  visit,
  waitFor,
  waitUntil,
} from "@ember/test-helpers";
import { module, test } from "qunit";
import { setupApplicationTest } from "ember-qunit";

function titles(selector: string) {
  return Array.from(document.querySelectorAll(selector), (element) =>
    element.textContent?.trim().replace(/\s+/g, " "),
  );
}

function liveEntries() {
  return Array.from(document.querySelectorAll<HTMLElement>("[data-test-live-entry]"), (entry) => {
    const title = entry.querySelector("[data-test-live-title]")?.textContent?.trim();

    return `${title}:${entry.dataset.status}`;
  });
}

module("Application | a DJ set", function (hooks) {
  setupApplicationTest(hooks);

  hooks.afterEach(function () {
    localStorage.removeItem("local-dj/hidden-columns");
  });

  test("the library lists every song, and searches and sorts on the server", async function (assert) {
    await visit("/");

    assert.dom("input[type=search]").isFocused("the search has the focus, not a window");
    assert.deepEqual(titles("tbody tr td:nth-child(5)"), ["Xu", "Yan", "Zed"], "sorted by artist");

    const table = document.querySelector("table");
    const rows = Array.from(document.querySelectorAll("tbody tr"));

    await click("th a[href*='sort=duration']");
    assert.deepEqual(titles("tbody tr td:nth-child(5)"), ["Zed", "Yan", "Xu"], "shortest first");
    assert.strictEqual(document.querySelector("table"), table, "a new sort keeps the table");
    assert.deepEqual(
      Array.from(document.querySelectorAll("tbody tr")),
      rows.toReversed(),
      "and moves the rows of the same songs",
    );

    await click("th a[href*='sort=-duration']");
    assert.deepEqual(titles("tbody tr td:nth-child(5)"), ["Xu", "Yan", "Zed"], "longest first");

    await click("th a[href*='sort=bpm']");
    assert.deepEqual(
      titles("tbody tr td:nth-child(2)"),
      ["98", "124", "—"],
      "lowest BPM first, songs without a BPM last",
    );

    await fillIn("input[type=search]", "bravo");
    assert.deepEqual(titles("tbody tr td:nth-child(5)"), ["Yan"]);
    assert.true(currentURL().includes("q=bravo"), "the search is in the URL");
  });

  test("a sort keeps the column widths, also after a resize", async function (assert) {
    /**
     * The test window is narrow. With all columns, each text column is at its smallest width.
     */
    localStorage.setItem(
      "local-dj/hidden-columns",
      '["bpm","duration","album","year","comment","disk","add"]',
    );
    await visit("/");

    const widths = () =>
      Array.from(document.querySelectorAll<HTMLElement>("thead th"), (th) => th.style.width);
    const title = "th:has([aria-label='Resize Title'])";
    const titleWidth = () =>
      parseFloat(document.querySelector<HTMLElement>(title)?.style.width ?? "");

    /**
     * The table measures its container after the first paint, and then shares the width.
     */
    await waitUntil(() => titleWidth() > 64);

    const before = titleWidth();

    await triggerEvent("[aria-label='Resize Title']", "keydown", { code: "ArrowRight" });
    await waitUntil(() => titleWidth() !== before);

    const resized = widths();

    assert.strictEqual(resized[0], "88px", "the preview column has its own width");
    assert.strictEqual(titleWidth(), before + 1, "the arrow key widens Title");

    await click("th a[href*='sort=title']");
    assert.deepEqual(widths(), resized);

    await click("th a[href*='sort=-title']");
    assert.deepEqual(widths(), resized);
  });

  test("a folder filter leaves songs out of the library, and a change scans again", async function (assert) {
    await visit("/");

    await click("[data-test-library-folders]");
    await click("details:has([data-test-filters]) summary");
    await fillIn("[data-test-filters] textarea[name=exclude]", "bravo.wav");
    await click("[data-test-filters] button[type=submit]");

    assert.dom("[data-test-exclude]").hasText("Not: bravo.wav");
    assert.deepEqual(
      titles("tbody tr td:nth-child(5)"),
      ["Xu", "Zed"],
      "the song by Yan is out of Preview",
    );

    await fillIn("[data-test-filters] textarea[name=exclude]", "");
    await click("[data-test-filters] button[type=submit]");

    assert.dom("[data-test-exclude]").doesNotExist();
    assert.deepEqual(titles("tbody tr td:nth-child(5)"), ["Xu", "Yan", "Zed"], "and back");
  });

  test("a song shows on disk, or Preview says why it cannot", async function (assert) {
    await visit("/");

    await click("[aria-label='Show Alpha on disk']");
    assert
      .dom("[data-test-disk-error]")
      .includesText("The file manager is off.", "the test server has no file manager");

    await click("[data-test-disk-error] button");
    assert.dom("[data-test-disk-error]").doesNotExist();
  });

  test("the library filters by a BPM range and a time range", async function (assert) {
    await visit("/");

    await fillIn("[data-test-min-bpm]", "100");
    assert.deepEqual(titles("tbody tr td:nth-child(5)"), ["Zed"], "124 BPM is 100 or more");
    assert.true(currentURL().includes("minBpm=100"), "the filter is in the URL");

    await fillIn("[data-test-min-bpm]", "");
    await fillIn("[data-test-max-bpm]", "120");
    assert.deepEqual(titles("tbody tr td:nth-child(5)"), ["Yan"], "a song with no BPM is left out");

    await fillIn("[data-test-max-bpm]", "");
    await fillIn("[data-test-min-time]", "1:30");
    assert.deepEqual(titles("tbody tr td:nth-child(5)"), ["Xu", "Yan"], "1:30 and longer");
    assert.true(currentURL().includes("minTime=90"), "the time is in seconds in the URL");

    await fillIn("[data-test-max-time]", "1");
    assert.dom("tbody tr").doesNotExist("nothing is from 1:30 to 1:00");

    await fillIn("[data-test-max-time]", "abc");
    assert.true(
      currentURL().includes("maxTime=60"),
      "text that is not a time does not change the list",
    );

    await fillIn("[data-test-min-time]", "");
    await fillIn("[data-test-max-time]", "2");
    assert.deepEqual(titles("tbody tr td:nth-child(5)"), ["Xu", "Yan", "Zed"], "2 is two minutes");
    assert.dom("[data-test-max-time]").hasValue("2:00");
  });

  test("the BPM and time ranges filter while the DJ types", async function (assert) {
    await visit("/");

    /**
     * `fillIn` also sends `change`, as when the DJ leaves the field. Typing sends only `input`.
     */
    const type = async (selector: string, text: string) => {
      const input = document.querySelector<HTMLInputElement>(selector);

      if (!input) throw new Error(`No ${selector}`);

      input.value = text;
      await triggerEvent(input, "input");
    };

    await type("[data-test-min-bpm]", "100");
    assert.deepEqual(titles("tbody tr td:nth-child(5)"), ["Zed"], "the BPM filters as it is typed");

    await type("[data-test-min-bpm]", "");
    await type("[data-test-min-time]", "1:3");
    assert.deepEqual(
      titles("tbody tr td:nth-child(5)"),
      ["Xu", "Yan", "Zed"],
      "1:3 is not a time yet",
    );
    assert.dom("[data-test-min-time]").hasValue("1:3", "the field keeps the text");

    await type("[data-test-min-time]", "1:30");
    assert.deepEqual(titles("tbody tr td:nth-child(5)"), ["Xu", "Yan"], "1:30 filters at once");

    await type("[data-test-min-time]", "1");
    assert
      .dom("[data-test-min-time]")
      .hasValue("1", "a minute does not turn into 1:00 while typing");

    await triggerEvent("[data-test-min-time]", "change");
    assert.dom("[data-test-min-time]").hasValue("1:00", "it does when the DJ leaves the field");
  });

  test("the preview button comes first, then BPM and Time, then the title", async function (assert) {
    await visit("/");

    assert.deepEqual(titles("thead th").slice(0, 4), ["Preview", "BPM", "Time", "Title"]);
    assert.dom("tbody tr:first-child td:first-child button").hasAria("label", /^Preview: /u);
  });

  test("songs that played and the playing song stay in place", async function (assert) {
    await visit("/");

    await click("[aria-label='Add Alpha to Live']");
    await click("[aria-label='Add Bravo to Live']");
    await click("[aria-label='Add Charlie to Live']");
    assert.deepEqual(liveEntries(), ["Alpha:queued", "Bravo:queued", "Charlie:queued"]);

    assert.dom("[data-test-header-remaining]").hasText("–", "no time left with no Live song");

    await click("[data-test-play-pause]");
    assert.dom("[data-test-now-playing-title]").hasText("Alpha");
    assert.deepEqual(liveEntries(), ["Alpha:playing", "Bravo:queued", "Charlie:queued"]);
    await waitUntil(() =>
      /^-0:5\d$/u.test(document.querySelector("[data-test-header-remaining]")?.textContent ?? ""),
    );
    assert
      .dom("[data-test-header-remaining]")
      .hasText(/^-0:5\d$/u, "the header counts down the 1:00 song");
    assert.dom("[aria-label='Move Alpha up']").doesNotExist("the playing song has no move buttons");
    assert
      .dom("[aria-label='Remove Alpha from Live']")
      .doesNotExist("the playing song cannot be removed");
    assert
      .dom("[aria-label='Move Bravo up']")
      .hasAttribute("aria-disabled", "", "the first queued song cannot go above the playing song");

    await waitFor("[data-test-waveform] [data-test-played]");
    assert.strictEqual(
      decodeURIComponent(
        document.querySelector("[data-test-waveform] [data-test-played]")?.getAttribute("src") ??
          "",
      ).match(/<rect /gu)?.length,
      1000,
      "the color waveform of the playing song",
    );

    await triggerKeyEvent("[data-test-waveform]", "keydown", "End");
    await waitUntil(
      () =>
        Number(document.querySelector("[data-test-waveform]")?.getAttribute("aria-valuenow")) > 50,
      { timeout: 5000 },
    );
    assert.true(
      Number(document.querySelector("[data-test-waveform]")?.getAttribute("aria-valuenow")) > 50,
      "End seeks near the end of the 60 second song",
    );
    await triggerKeyEvent("[data-test-waveform]", "keydown", "Home");

    await click("[aria-label='Move Charlie up']");
    assert.deepEqual(liveEntries(), ["Alpha:playing", "Charlie:queued", "Bravo:queued"]);

    await click("[aria-label='Next song']");
    assert.dom("[data-test-now-playing-title]").hasText("Charlie");
    assert.deepEqual(liveEntries(), ["Alpha:played", "Charlie:playing", "Bravo:queued"]);
    assert.dom("[aria-label='Move Alpha down']").doesNotExist("a song that played cannot move");

    const playlist = await (
      await fetch(
        document.querySelector<HTMLAnchorElement>("[data-test-export-playlist]")?.href ?? "",
      )
    ).text();

    assert.deepEqual(
      playlist.split("\n").filter((line) => line.startsWith("#EXTINF")),
      ["#EXTINF:60,Zed - Alpha", "#EXTINF:120,Xu - Charlie", "#EXTINF:90,Yan - Bravo"],
      "Export playlist downloads the set in order",
    );

    const opened: unknown[][] = [];
    const open = window.open.bind(window);

    window.open = (...args: unknown[]) => {
      opened.push(args);

      return null;
    };

    try {
      await click("[data-test-open-display]");
    } finally {
      window.open = open;
    }

    const url = String(opened[0]?.[0]);

    assert.strictEqual(url, "/display", "Open display opens the display route");

    await visit(url);
    assert.dom("[data-test-now-playing-title]").hasText("Charlie", "the song that the room hears");
    assert.deepEqual(
      titles("[data-test-history-title]"),
      ["Alpha", "Charlie"],
      "the songs that played and the playing song, and not the songs that come next",
    );
    assert
      .dom("[data-test-history-entry][data-status=playing]")
      .includesText("Charlie", "the playing song is last");
    assert
      .dom("[data-test-history-entry][data-status=playing] [data-test-currently-playing]")
      .hasText("Currently playing");
    assert.dom("[data-test-currently-playing]").exists({ count: 1 });
    assert.dom("[data-test-live-entry]").doesNotExist("the display has no Live list");

    await fetch("/api/decks/live/next", { method: "POST" });
    await waitUntil(() => titles("[data-test-history-title]").length === 3, { timeout: 5000 });
    assert.deepEqual(
      titles("[data-test-history-title]"),
      ["Alpha", "Charlie", "Bravo"],
      "the display follows the server",
    );
    assert.dom("[data-test-history-entry][data-status=playing]").includesText("Bravo");

    await visit("/");
    await click("[aria-label='Add Alpha to Live']");
    await click("[aria-label='Remove Alpha from Live']");
    assert.deepEqual(liveEntries(), ["Alpha:played", "Charlie:played", "Bravo:playing"]);
  });

  test("a silence between songs counts down, then the next song plays", async function (assert) {
    await visit("/");
    assert.dom("[data-test-silence-gap]").hasValue("0", "no silence at the start");

    await click("[aria-label='Add Charlie to Live']");
    await click("[aria-label='Add Alpha to Live']");
    await click("[aria-label='Play Charlie now']");
    assert.dom("[data-test-now-playing-title]").hasText("Charlie");
    await fillIn("[data-test-silence-gap]", "2");
    assert.dom("[data-test-silence-left]").doesNotExist("the silence waits for the song to end");

    await triggerKeyEvent("[data-test-waveform]", "keydown", "End");
    await waitFor("[data-test-silence-left]", { timeout: 5000 });
    assert.dom("[data-test-silence-left]").hasText(/^Next song in 0:0[12]$/u);
    assert.dom("[data-test-now-playing-silence]").hasText(/^Next song in 0:0[12]$/u);
    assert.dom("[data-test-silence-progress]").exists({ count: 2 });
    await waitUntil(() => liveEntries().at(-2) === "Charlie:played", { timeout: 5000 });
    assert.deepEqual(
      liveEntries().slice(-2),
      ["Charlie:played", "Alpha:queued"],
      "the song that ended is played, and the next one waits",
    );

    await waitUntil(
      () => document.querySelector("[data-test-now-playing-title]")?.textContent === "Alpha",
      { timeout: 5000 },
    );
    assert.dom("[data-test-silence-left]").doesNotExist();
    await waitUntil(() => liveEntries().at(-1) === "Alpha:playing", { timeout: 5000 });
    assert.deepEqual(liveEntries().slice(-2), ["Charlie:played", "Alpha:playing"]);

    await fillIn("[data-test-silence-gap]", "0");
  });

  test("Preview plays on the server while Live keeps its song", async function (assert) {
    await visit("/");

    const live = document.querySelector("[data-test-now-playing-title]")?.textContent;

    assert.dom("[data-test-preview-player]").includesText("Nothing to preview");
    assert.dom("[data-test-preview-play-pause]").hasAttribute("aria-disabled", "");

    await click("[aria-label='Preview: Bravo']");
    assert.dom("[data-test-preview-title]").hasText("Bravo");
    assert.dom("[aria-label='Pause the preview: Bravo']").hasAttribute("aria-pressed", "true");

    /**
     * The position comes from mpv on the server, through the event stream.
     */
    await waitUntil(
      () =>
        document.querySelector("[data-test-preview-player] [data-test-elapsed]")?.textContent !==
        "0:00",
      { timeout: 5000 },
    );
    assert.strictEqual(document.querySelector("[data-test-now-playing-title]")?.textContent, live);

    await click("[aria-label='Pause the preview']");
    assert.dom("[aria-label='Resume the preview: Bravo']").exists("the row shows the paused song");

    await click("[aria-label='Forward 10 seconds']");
    assert
      .dom("[data-test-preview-player] [data-test-elapsed]")
      .hasText(/^0:1\d$/, "about 10 seconds in");

    await click("[aria-label='Stop the preview']");
    assert.dom("[data-test-preview-player]").includesText("Nothing to preview");
  });

  test("the Tools tile has both volumes, and stays open", async function (assert) {
    await visit("/");

    const volumes = async () => {
      const response = await fetch("/api/decks");
      const json = (await response.json()) as {
        data: { id: string; attributes: { volume: number } }[];
      };

      return Object.fromEntries(json.data.map((deck) => [deck.id, deck.attributes.volume]));
    };

    assert.dom("header [data-test-volume]").doesNotExist("the header has no volumes");
    assert.dom("[aria-label=Tools] [data-test-volume]").exists({ count: 2 });
    assert.dom("[aria-label=Tools] button[aria-label^=Close]").doesNotExist("it cannot close");

    await fillIn("[data-test-volume=preview]", "30");
    await fillIn("[data-test-volume=live]", "70");
    assert.deepEqual(await volumes(), { preview: 30, live: 70 }, "mpv on the server has them");
    assert.dom("[data-test-volume=preview] + output").hasText("30%");

    await fillIn("[data-test-volume=preview]", "100");
    await fillIn("[data-test-volume=live]", "100");
  });

  test("the DJ picks the columns, and the Comment column starts hidden", async function (assert) {
    localStorage.removeItem("local-dj/hidden-columns");
    await visit("/");

    const headers = () => titles("thead th");
    const cellsOf = (name: string) =>
      titles(`tbody tr td:nth-child(${headers().indexOf(name) + 1})`);

    assert.notOk(headers().includes("Comment"), "no Comment column at first");

    await click("[data-test-columns]");
    assert.dom("[data-test-column-toggle=comment]").isNotChecked();
    assert.dom("[data-test-column-toggle=title]").doesNotExist("the title always shows");

    await click("[data-test-column-toggle=comment]");
    assert.deepEqual(cellsOf("Comment"), ["", "", "Peak time, 8A"], "the comment tag, by artist");

    await click("[data-test-column-toggle=artist]");
    assert.notOk(headers().includes("Artist"), "the Artist column is hidden");

    assert.strictEqual(
      localStorage.getItem("local-dj/hidden-columns"),
      '["artist"]',
      "the browser keeps the choice",
    );
  });

  test("the columns that the browser kept stay hidden", async function (assert) {
    localStorage.setItem("local-dj/hidden-columns", '["album"]');
    await visit("/");

    assert.notOk(titles("thead th").includes("Album"));
    assert.ok(titles("thead th").includes("Comment"));
  });

  test("Alt and a direction key moves the focus and the tiles", async function (assert) {
    const PREVIEW = "[aria-labelledby=preview-heading]";
    const LIVE = "[aria-labelledby=live-heading]";

    await visit("/");

    const left = (selector: string) =>
      document.querySelector(selector)?.getBoundingClientRect().left ?? NaN;
    const alt = (code: string, shiftKey = false) =>
      triggerEvent(document.activeElement ?? document.body, "keydown", {
        code,
        key: code.slice(3).toLowerCase(),
        altKey: true,
        shiftKey,
      });

    await focus("input[type=search]");
    await alt("KeyL");
    assert.dom("[data-test-play-pause]").isFocused("Live has the focus");

    await alt("KeyJ");
    assert.dom("input[type=search]").isFocused("Preview gets its focus back");

    assert.true(left(PREVIEW) < left(LIVE), "Preview starts on the left");
    await alt("KeyL", true);
    await waitUntil(() => left(PREVIEW) > left(LIVE));
    assert.dom("input[type=search]").isFocused("the moved tile keeps the focus");

    localStorage.removeItem("local-dj/layout");
  });

  test("a playlist file opens in its own window, next to the library", async function (assert) {
    await visit("/");

    await click("[data-test-choose-playlist]");
    assert
      .dom("[data-test-load-playlist]")
      .exists("with no file dialog on the server, the upload from this device stays");
    assert.dom(document.body).includesText("This computer has no file dialog");

    const before = liveEntries().length;
    const content = [
      "#EXTM3U",
      "#EXTINF:90,Yan - Bravo",
      "/another/computer/bravo.wav",
      "#EXTINF:60,Zed - Alpha",
      "alpha.wav",
      "#EXTINF:5,Nobody - Missing",
      "missing.mp3",
    ].join("\n");

    await triggerEvent("[data-test-load-playlist]", "change", {
      files: [new File([content], "Warm up.m3u8")],
    });
    await waitFor("[data-test-playlist]");

    assert.dom("[data-test-playlist]").hasAttribute("aria-label", "Playlist Warm up");
    assert.dom("[data-test-preview-player]").exists("the library window is still open");
    assert.deepEqual(
      Array.from(
        document.querySelectorAll("[data-test-playlist-song] button[aria-pressed]"),
        (button) => button.getAttribute("aria-label"),
      ),
      ["Preview: Bravo", "Preview: Alpha"],
      "matched by the end of the path, in playlist order",
    );
    assert.strictEqual(document.querySelectorAll("[data-test-playlist-song]").length, 2);
    assert.dom("[data-test-playlist]").includesText("1 song not in the library");

    await click("[data-test-add-all]");
    await waitUntil(() => liveEntries().length === before + 2, { timeout: 5000 });
    assert.deepEqual(
      liveEntries().slice(before),
      ["Bravo:queued", "Alpha:queued"],
      "in playlist order",
    );

    const rows = Array.from(document.querySelectorAll("[data-test-live-entry]"));
    const alphaAgain = rows.at(-1);
    const firstAlpha = rows.findIndex(
      (row) => row.querySelector("[data-test-live-title]")?.textContent?.trim() === "Alpha",
    );

    assert.true(firstAlpha < rows.length - 1, "Alpha was already in the set");
    assert
      .dom(alphaAgain?.querySelector("[data-test-repeat]") ?? null)
      .hasText(`Repeat of ${firstAlpha + 1} ·`, "a song that is already in the set is marked");

    await click("[data-test-show-in-preview]");
    assert.true(currentURL().includes("playlist="), "the source is in the URL");
    assert.deepEqual(
      titles("tbody tr td:nth-child(5)"),
      ["Yan", "Zed"],
      "Preview shows the playlist, in its order",
    );

    await click("[aria-label='Close the window of Warm up']");
    assert.dom("[data-test-playlist]").doesNotExist("the window closes");
    assert
      .dom("[data-test-source] option:checked")
      .hasText("Warm up", "the playlist stays a source");

    await click("[data-test-toggle-window]");
    assert.dom("[data-test-playlist]").exists("the window opens again");
    assert.dom("[data-test-toggle-window]").hasText("Close its window");
    assert.dom("[data-test-toggle-window]").isFocused("the focus stays on the button");

    await click("[data-test-toggle-window]");
    assert.dom("[data-test-playlist]").doesNotExist();

    await select("[data-test-source]", "");
    assert.deepEqual(
      titles("tbody tr td:nth-child(5)"),
      ["Xu", "Yan", "Zed"],
      "back to the library",
    );

    await select(
      "[data-test-source]",
      document.querySelector<HTMLOptionElement>("[data-test-source] option:last-child")?.value ??
        "",
    );
    await click("[data-test-forget-playlist]");
    await waitUntil(
      () => document.querySelector("[data-confirm]")?.getAttribute("aria-disabled") !== "true",
    );
    await click("[data-confirm]");
    assert.dom("[data-test-source]").doesNotExist("a forgotten playlist leaves no source to pick");
  });

  test("Clear list empties Live, but the playing song stays", async function (assert) {
    await visit("/");
    await click("[aria-label='Add Alpha to Live']");

    const playing = liveEntries().filter((entry) => entry.endsWith(":playing"));

    assert.strictEqual(playing.length, 1, "a song plays");
    assert.true(liveEntries().length > 1, "with other songs in the list");

    await click("[data-test-clear-live]");
    await waitUntil(
      () => document.querySelector("[data-confirm]")?.getAttribute("aria-disabled") !== "true",
    );
    await click("[data-confirm]");
    await waitUntil(() => liveEntries().length === 1, { timeout: 5000 });

    assert.deepEqual(liveEntries(), playing);
  });

  test("when a player stops, a dialog asks to restart it, and the song plays on", async function (assert) {
    await visit("/");
    await click("[aria-label='Add Bravo to Live']");

    const playing = liveEntries().filter((entry) => entry.endsWith(":playing"));

    assert.dom("[data-test-player-stopped]").isNotVisible("no dialog while both players run");

    await fetch("/api/test/crash/live", { method: "POST" });
    await waitFor("[data-test-player-stopped][open]", { timeout: 5000 });
    assert.dom("[data-test-player-stopped]").includesText("The Live player stopped.");

    await click("[data-test-restart-player]");
    await waitUntil(() => !document.querySelector("[data-test-player-stopped][open]"), {
      timeout: 5000,
    });

    assert.dom("[data-test-player-stopped]").isNotVisible("the dialog closes after the restart");
    assert.deepEqual(
      liveEntries().filter((entry) => entry.endsWith(":playing")),
      playing,
      "Live has the same song",
    );
  });

  test("a song that cannot play shows the reason, and Live goes on", async function (assert) {
    const response = await fetch("/api/test/broken-folder", { method: "POST" });
    const { id } = (await response.json()) as { id: string };

    await visit("/?q=broken");
    await click("[aria-label='Add broken to Live']");
    await click("[aria-label='Play broken now']");
    await waitFor("[data-test-live-error]", { timeout: 5000 });

    assert
      .dom("[data-test-live-error]")
      .hasText("Could not play: unrecognized file format.", "the reason from mpv shows");
    assert.true(liveEntries().includes("broken:failed"), "the song is marked as failed");

    /**
     * Removing the folder takes the song out of Live. The page shows that before the test ends.
     */
    await fetch(`/api/library-folders/${id}`, { method: "DELETE" });
    await waitUntil(() => !document.querySelector("[data-test-live-error]"), { timeout: 5000 });
  });
});
