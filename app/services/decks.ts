import Service, { service } from "@ember/service";

import { playNextLive, queryDecks, unloadDeck, updateDeck } from "#app/builders/decks.ts";

import { policy } from "./store.ts";

import type Store from "./store.ts";
import type Owner from "@ember/owner";
import type { SingleResourceDocument } from "@warp-drive/core/types/spec/json-api-raw";
import type { Deck, Track } from "#app/data/schemas.ts";

/**
 * The two mpv players on the server. The browser is a remote control:
 * it sends changes, and the server streams the state of each deck back.
 */
export default class DecksService extends Service {
  @service declare store: Store;

  #events: EventSource;

  constructor(owner: Owner) {
    super(owner);

    this.#events = new EventSource("/api/events");
    this.#events.addEventListener("deck", (event) => {
      this.store.push(JSON.parse((event as MessageEvent<string>).data) as SingleResourceDocument);
    });
    this.#events.addEventListener("live-entries", () => {
      policy.invalidateRequestsForType("live-entry", this.store);
    });
  }

  async load() {
    await this.store.request(queryDecks());
  }

  #deck(id: Deck["id"]) {
    const deck = this.store.peekRecord<Deck>({ type: "deck", id });

    if (!deck) throw new Error(`The server did not send the ${id} deck.`);

    return deck;
  }

  get preview() {
    return this.#deck("preview");
  }

  get live() {
    return this.#deck("live");
  }

  isPreviewing = (track: Track) => this.preview.track?.id === track.id && !this.preview.paused;

  togglePreview = (track: Track) => {
    const deck = this.preview;

    if (deck.track?.id === track.id) {
      return this.store.request(updateDeck(deck, { paused: !deck.paused }));
    }

    return this.store.request(updateDeck(deck, {}, track));
  };

  togglePause = (deck: Deck) => {
    if (deck.id === "live" && !deck.track) {
      return this.store.request(playNextLive(deck));
    }

    return this.store.request(updateDeck(deck, { paused: !deck.paused }));
  };

  seek = (deck: Deck, position: number) => this.store.request(updateDeck(deck, { position }));

  /**
   * Moves by a number of seconds, and stays inside the song.
   */
  skip = (deck: Deck, seconds: number) =>
    this.seek(deck, Math.min(Math.max(deck.position + seconds, 0), Math.max(deck.duration - 1, 0)));

  stopPreview = () => this.store.request(unloadDeck(this.preview));

  setOutput = (deck: Deck, outputId: string) => this.store.request(updateDeck(deck, { outputId }));

  setVolume = (deck: Deck, volume: number) => this.store.request(updateDeck(deck, { volume }));

  setGap = (gap: number) => this.store.request(updateDeck(this.live, { gap }));

  next = () => this.store.request(playNextLive(this.live));

  willDestroy() {
    this.#events.close();
  }
}

declare module "@ember/service" {
  interface Registry {
    decks: DecksService;
  }
}
