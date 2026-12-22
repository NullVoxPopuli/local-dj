import { EventEmitter } from "node:events";

import { Deck, type DeckId, type DeckOptions, type DeckState } from "./deck.ts";
import { type Library, LibraryError } from "./library.ts";

/**
 * The Preview and Live decks, and the rules that tie Live to the Live list.
 * The server plays the next song when one ends, so the set goes on with no browser open.
 */
export class Decks extends EventEmitter<{ deck: [DeckState]; live: [] }> {
  readonly preview: Deck;
  readonly live: Deck;
  readonly #library: Library;

  private constructor(library: Library, preview: Deck, live: Deck) {
    super();
    this.#library = library;
    this.preview = preview;
    this.live = live;

    for (const deck of [preview, live]) {
      deck.on("change", (state) => this.emit("deck", state));
    }

    library.on("live", () => this.emit("live"));

    live.on("ended", () => {
      this.#ended().catch((error: unknown) =>
        console.error("Could not play the next song.", error),
      );
    });

    live.on("failed", (reason, loadedPaused) => {
      this.#failed(reason, loadedPaused).catch((error: unknown) =>
        console.error("Could not play the next song.", error),
      );
    });
  }

  static async start(library: Library, options: Omit<DeckOptions, "outputId"> = {}) {
    const { outputs, volumes } = library;
    const decks = new Decks(
      library,
      await Deck.start("preview", {
        ...options,
        outputId: outputs.preview,
        volume: volumes.preview,
      }),
      await Deck.start("live", {
        ...options,
        outputId: outputs.live,
        volume: volumes.live,
        gap: library.gap,
      }),
    );

    await decks.#restore();

    return decks;
  }

  /**
   * After a restart, Live has the song that was playing, paused at its start.
   */
  async #restore() {
    const playing = this.#library.live.find((entry) => entry.status === "playing");

    if (playing) {
      await this.live.load(this.#library.track(playing.trackId), { paused: true });
    }
  }

  deck(id: string) {
    if (id === "preview") return this.preview;
    if (id === "live") return this.live;

    throw new LibraryError(404, `No deck with id "${id}". The decks are "preview" and "live".`);
  }

  get all() {
    return [this.preview, this.live];
  }

  async setOutput(id: DeckId, outputId: string) {
    await this.deck(id).setOutput(outputId);
    await this.#library.setOutput(id, outputId);
  }

  async setVolume(id: DeckId, volume: number) {
    const deck = this.deck(id);

    await deck.setVolume(volume);
    await this.#library.setVolume(id, deck.state.volume);
  }

  async setGap(gap: number) {
    this.live.setGap(gap);
    await this.#library.setGap(this.live.state.gap);
  }

  /**
   * With a gap, the song that ended is marked as played and Live is silent for the gap,
   * so the dancers can leave or join the floor. The next song is picked after the gap,
   * so a change to the list during the silence counts.
   */
  async #ended() {
    const hasQueued = this.#library.live.some((entry) => entry.status === "queued");

    if (this.live.state.gap > 0 && hasQueued) {
      await this.#finishPlaying();
      await this.live.stop();

      if (!(await this.live.silence())) return;
    }

    await this.next();
  }

  /**
   * The song that mpv could not play is marked as failed, with mpv's reason,
   * and the set goes on as after a song that ended, with the silence too.
   * A song that was loaded paused, such as after a restart of local-dj,
   * does not start the next song, so the music never starts by itself.
   */
  async #failed(reason: string, loadedPaused: boolean) {
    const playing = this.#library.live.find((entry) => entry.status === "playing");

    if (playing) await this.#library.fail(playing.id, `Could not play: ${reason}.`);

    if (loadedPaused) {
      await this.live.stop();

      return;
    }

    await this.#ended();
  }

  async #finishPlaying() {
    const playing = this.#library.live.find((entry) => entry.status === "playing");

    if (playing) await this.#library.finish(playing.id);
  }

  async playEntry(entryId: string) {
    this.live.endSilence();

    const entry = await this.#library.play(entryId);

    await this.live.load(this.#library.track(entry.trackId), { paused: false });

    return entry;
  }

  async next() {
    this.live.endSilence();

    const upNext = this.#library.live.find((entry) => entry.status === "queued");

    if (upNext) {
      await this.playEntry(upNext.id);

      return;
    }

    await this.#finishPlaying();
    await this.live.stop();
  }

  close() {
    for (const deck of this.all) deck.close();
  }
}
