import Component from "@glimmer/component";
import { uniqueId } from "@ember/helper";
import { service } from "@ember/service";

import { Button } from "nvp.ui/button";

import { canPickOutput, type Player } from "#app/audio/player.ts";
import SpeakerIcon from "~icons/material-symbols/speaker-outline";

import type OutputsService from "#app/services/outputs.ts";

interface Signature {
  Element: HTMLDivElement;
  Args: {
    player: Player;
    label: string;
  };
}

/**
 * Picks the device that one player plays to.
 */
export class OutputPicker extends Component<Signature> {
  @service declare outputs: OutputsService;

  pick = (event: Event) => {
    void this.args.player.setOutput((event.target as HTMLSelectElement).value);
  };

  nameOf = (device: MediaDeviceInfo, index: number) => device.label || `Output ${index + 1}`;

  <template>
    {{#let (uniqueId) as |id|}}
      <div class="output-picker" ...attributes>
        <label for={{id}}>
          <SpeakerIcon aria-hidden="true" />
          {{@label}}
        </label>

        {{#if canPickOutput}}
          <select id={{id}} {{on "change" this.pick}}>
            <option value="" selected={{eq @player.outputId ""}}>System default</option>
            {{#each this.outputs.devices as |device index|}}
              {{#unless (eq device.deviceId "default")}}
                <option value={{device.deviceId}} selected={{eq @player.outputId device.deviceId}}>
                  {{this.nameOf device index}}
                </option>
              {{/unless}}
            {{/each}}
          </select>

          {{#unless this.outputs.hasNames}}
            <Button @onClick={{this.outputs.showNames}}>Show device names</Button>
          {{/unless}}
        {{else}}
          <span id={{id}}>This browser always plays to the system default. Use Chrome or Edge to
            pick a device.</span>
        {{/if}}

        {{#if @player.outputError}}
          <p class="error" role="alert">{{@player.outputError}}</p>
        {{/if}}
      </div>
    {{/let}}

    <style scoped>
      .output-picker {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--gap-2);
      }

      label {
        display: inline-flex;
        align-items: center;
        gap: var(--gap-1);
        font-weight: 600;
      }

      select {
        flex: 1;
        min-inline-size: 12rem;
        padding: var(--padding-1) var(--padding-2);
        border-radius: var(--radius);
      }

      .error {
        flex-basis: 100%;
        margin: 0;
        color: var(--color-danger-text);
      }
    </style>
  </template>
}
