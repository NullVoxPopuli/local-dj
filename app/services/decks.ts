import { tracked } from "@glimmer/tracking";
import Service, { service } from "@ember/service";

import {
  playNextLive,
  queryDecks,
  restartDeck,
  unloadDeck,
  updateDeck,
} from "#app/builders/decks.ts";

import type Store from "./store.ts";
import type Owner from "@ember/owner";
import type {
  CollectionResourceDocument,
  SingleResourceDocument,
} from "@warp-drive/core/types/spec/json-api-raw";
import type { Type } from "@warp-drive/core/types/symbols";
import type { Deck, LiveEntry, Track } from "#app/data/schemas.ts";

/**
 * Longer than the server needs to send an event, so a request never waits long
 * when the event stream is down.
 */
const LIVE_WAIT = 2000;

/**
 * The two mpv players on the server. The browser is a remote control:
 * it sends changes, and the server streams the state of each deck back.
 */
export default class DecksService extends Service {
  @service declare store: Store;

  #events: EventSource;

  /**
   * The Live list, from the event stream only. `undefined` until the first event.
   */
  @tracked liveEntries: LiveEntry[] | undefined;

  #liveVersion = -1;
  #liveWaiters = new Set<{ version: number; done: () => void }>();

  constructor(owner: Owner) {
    super(owner);

    this.#events = new EventSource("/api/events");
    this.#events.addEventListener("deck", (event) => {
      this.store.push(JSON.parse((event as MessageEvent<string>).data) as SingleResourceDocument);
    });
    this.#events.addEventListener("live-entries", (event) => {
      const document = JSON.parse(
        (event as MessageEvent<string>).data,
      ) as CollectionResourceDocument<LiveEntry[typeof Type]> & { meta: { version: number } };

      this.liveEntries = this.store.push<LiveEntry>(document);
      this.#liveVersion = document.meta.version;

      for (const waiter of this.#liveWaiters) {
        if (waiter.version <= this.#liveVersion) waiter.done();
      }
    });
  }

  /**
   * Resolves when the Live list from the event stream includes the change of version `version`,
   * or after `LIVE_WAIT`.
   */
  liveVersionShown(version: number) {
    if (version <= this.#liveVersion) return Promise.resolve();

    return new Promise<void>((resolve) => {
      const waiter = {
        version,
        done: () => {
          clearTimeout(timer);
          this.#liveWaiters.delete(waiter);
          resolve();
        },
      };
      const timer = setTimeout(waiter.done, LIVE_WAIT);

      this.#liveWaiters.add(waiter);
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

  get crashed() {
    return [this.preview, this.live].filter((deck) => deck.crashed);
  }

  /**
   * Restarts every deck whose mpv stopped.
   */
  restartCrashed = () =>
    Promise.all(this.crashed.map((deck) => this.store.request(restartDeck(deck))));

  willDestroy() {
    this.#events.close();
  }
}

declare module "@ember/service" {
  interface Registry {
    decks: DecksService;
  }
}
