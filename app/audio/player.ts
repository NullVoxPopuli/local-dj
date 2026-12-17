import { tracked } from "@glimmer/tracking";
import { waitForPromise } from "@ember/test-waiters";

import { audioURL } from "#app/builders/tracks.ts";

import type { Track } from "#app/data/schemas.ts";

export const canPickOutput = "setSinkId" in HTMLMediaElement.prototype;

function readOutput(storageKey: string) {
  try {
    return localStorage.getItem(storageKey) ?? "";
  } catch {
    return "";
  }
}

function saveOutput(storageKey: string, deviceId: string) {
  try {
    localStorage.setItem(storageKey, deviceId);
  } catch {
    /**
     * Without storage, the choice lasts until the page reloads.
     */
  }
}

/**
 * One audio element and its output device.
 * Preview and Live each have one, so each can play to its own device.
 */
export class Player {
  readonly audio = new Audio();
  readonly #storageKey: string;

  @tracked track: Track | undefined;
  @tracked currentTime = 0;
  @tracked duration = 0;
  @tracked paused = true;
  @tracked outputId: string;
  @tracked outputError: string | undefined;

  constructor(storageKey: string, onEnded?: () => void) {
    this.#storageKey = storageKey;
    this.outputId = readOutput(storageKey);
    this.audio.preload = "auto";

    this.audio.addEventListener("timeupdate", () => (this.currentTime = this.audio.currentTime));
    this.audio.addEventListener("durationchange", () => (this.duration = this.audio.duration || 0));
    this.audio.addEventListener("play", () => (this.paused = false));
    this.audio.addEventListener("pause", () => (this.paused = true));

    if (onEnded) this.audio.addEventListener("ended", onEnded);

    if (this.outputId) {
      void this.setOutput(this.outputId);
    }
  }

  load(track: Track) {
    this.track = track;
    this.currentTime = 0;
    this.duration = track.duration;
    this.audio.src = audioURL(track);
  }

  play() {
    return waitForPromise(this.audio.play());
  }

  pause() {
    this.audio.pause();
  }

  stop() {
    this.audio.pause();
    this.audio.removeAttribute("src");
    this.audio.load();
    this.track = undefined;
    this.currentTime = 0;
    this.duration = 0;
  }

  seek = (seconds: number) => {
    this.audio.currentTime = seconds;
    this.currentTime = seconds;
  };

  setOutput = async (deviceId: string) => {
    if (!canPickOutput) return;

    try {
      await waitForPromise(this.audio.setSinkId(deviceId));
      this.outputId = deviceId;
      this.outputError = undefined;
      saveOutput(this.#storageKey, deviceId);
    } catch (error) {
      this.outputError = `Could not use this device: ${(error as Error).message}`;
    }
  };
}
