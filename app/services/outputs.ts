import { tracked } from "@glimmer/tracking";
import Service from "@ember/service";
import { waitForPromise } from "@ember/test-waiters";

import { getPromiseState } from "reactiveweb/get-promise-state";

import type Owner from "@ember/owner";

async function listOutputs() {
  const devices = await navigator.mediaDevices.enumerateDevices();

  /**
   * Without permission, a browser can list a device with no id, which the player cannot pick.
   */
  return devices.filter((device) => device.kind === "audiooutput" && device.deviceId);
}

/**
 * The audio outputs of this computer, kept up to date as devices come and go.
 */
export default class OutputsService extends Service {
  @tracked request = waitForPromise(listOutputs());

  #refresh = () => {
    this.request = waitForPromise(listOutputs());
  };

  constructor(owner: Owner) {
    super(owner);
    navigator.mediaDevices.addEventListener("devicechange", this.#refresh);
  }

  get devices() {
    return getPromiseState(this.request).resolved ?? [];
  }

  /**
   * Browsers hide device names until the page may use a microphone.
   */
  get hasNames() {
    return this.devices.some((device) => device.label);
  }

  showNames = async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });

    for (const track of stream.getTracks()) {
      track.stop();
    }

    this.#refresh();
  };

  willDestroy() {
    navigator.mediaDevices.removeEventListener("devicechange", this.#refresh);
  }
}

declare module "@ember/service" {
  interface Registry {
    outputs: OutputsService;
  }
}
