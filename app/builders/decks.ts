import { cacheKeyFor } from "@warp-drive/core";
import { withReactiveResponse } from "@warp-drive/core/request";

import type { Deck, Output, Track } from "#app/data/schemas.ts";

export function queryDecks() {
  return withReactiveResponse<Deck[]>({
    url: "/api/decks",
    method: "GET",
    op: "query",
    cacheOptions: { types: ["deck"] },
  });
}

export function queryOutputs() {
  return withReactiveResponse<Output[]>({
    url: "/api/outputs",
    method: "GET",
    op: "query",
    cacheOptions: { types: ["output"] },
  });
}

interface DeckChange {
  paused?: boolean;
  /**
   * Seconds from the start of the song.
   */
  position?: number;
  outputId?: string;
  volume?: number;
  /**
   * Seconds of silence between two songs, on Live only.
   */
  gap?: number;
}

/**
 * The server answers after mpv took the change, with the new state of the deck.
 */
export function updateDeck(deck: Deck, attributes: DeckChange, track?: Track) {
  return withReactiveResponse<Deck>({
    url: `/api/decks/${deck.id}`,
    method: "PATCH",
    op: "updateRecord",
    records: [cacheKeyFor(deck)],
    body: JSON.stringify({
      data: {
        type: "deck",
        id: deck.id,
        attributes,
        relationships: track ? { track: { data: { type: "track", id: track.id } } } : undefined,
      },
    }),
  });
}

/**
 * Stops the deck and unloads its song. The server allows it on Preview only.
 */
export function unloadDeck(deck: Deck) {
  return withReactiveResponse<Deck>({
    url: `/api/decks/${deck.id}`,
    method: "PATCH",
    op: "updateRecord",
    records: [cacheKeyFor(deck)],
    body: JSON.stringify({
      data: { type: "deck", id: deck.id, relationships: { track: { data: null } } },
    }),
  });
}

/**
 * Live moves to the next queued song, or stops when there is none.
 */
export function playNextLive(deck: Deck) {
  return withReactiveResponse<Deck>({
    url: "/api/decks/live/next",
    method: "POST",
    op: "updateRecord",
    records: [cacheKeyFor(deck)],
  });
}

/**
 * Starts a new mpv for the deck after its mpv stopped,
 * with the song it had, at the same position.
 */
export function restartDeck(deck: Deck) {
  return withReactiveResponse<Deck>({
    url: `/api/decks/${deck.id}/restart`,
    method: "POST",
    op: "updateRecord",
    records: [cacheKeyFor(deck)],
  });
}
