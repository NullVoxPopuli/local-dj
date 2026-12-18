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

    live.on("ended", () => {
      this.next().catch((error: unknown) => console.error("Could not play the next song.", error));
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
      await Deck.start("live", { ...options, outputId: outputs.live, volume: volumes.live }),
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

  async playEntry(entryId: string) {
    const entry = await this.#library.play(entryId);

    await this.live.load(this.#library.track(entry.trackId), { paused: false });
    this.emit("live");

    return entry;
  }

  async next() {
    const upNext = this.#library.live.find((entry) => entry.status === "queued");

    if (upNext) {
      await this.playEntry(upNext.id);

      return;
    }

    const playing = this.#library.live.find((entry) => entry.status === "playing");

    if (playing) await this.#library.finish(playing.id);

    await this.live.stop();
    this.emit("live");
  }

  close() {
    for (const deck of this.all) deck.close();
  }
}
