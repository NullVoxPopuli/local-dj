import Component from "@glimmer/component";
import { uniqueId } from "@ember/helper";
import { service } from "@ember/service";

import { Button } from "nvp.ui/button";

import ColumnsIcon from "~icons/material-symbols/view-column-outline";

import type LibraryColumnsService from "#app/services/library-columns.ts";

interface Signature {
  Args: {
    /**
     * The columns that the DJ can show or hide.
     */
    columns: { key: string; name: string }[];
  };
}

/**
 * A popover, not a menu: a menu closes after each choice, and the DJ often changes several columns.
 */
export class ColumnPicker extends Component<Signature> {
  @service("library-columns") declare libraryColumns: LibraryColumnsService;

  toggle = (key: string, event: Event) => {
    this.libraryColumns.setShown(key, (event.target as HTMLInputElement).checked);
  };

  <template>
    {{#let (uniqueId) as |id|}}
      <span class="anchor">
        <Button popovertarget={{id}} data-test-columns>
          <:start><ColumnsIcon class="icon" aria-hidden="true" /></:start>
          <:default>Columns</:default>
        </Button>
      </span>
      <div id={{id}} popover class="picker">
        <fieldset>
          <legend>Columns</legend>
          {{#each @columns as |column|}}
            <label>
              <input
                type="checkbox"
                checked={{this.libraryColumns.isShown column.key}}
                {{on "change" (fn this.toggle column.key)}}
                data-test-column-toggle={{column.key}}
              />
              {{column.name}}
            </label>
          {{/each}}
        </fieldset>
      </div>
    {{/let}}

    <style scoped>
      .anchor {
        anchor-name: --column-picker;
      }

      .icon {
        position: relative;
        top: calc((1em - 1cap) / 2);
        inline-size: 1em;
        block-size: 1em;
      }

      /**
       * The button is at the right edge of the filters, so the picker opens down and to the left.
       */
      .picker {
        position-anchor: --column-picker;
        position-area: block-end span-inline-start;
        position-try-fallbacks: flip-block;
        inset: auto;
        margin: var(--gap-1) 0;
        padding: var(--padding-2) var(--padding-3);
        border: var(--border-width) var(--border-style) var(--border-color);
        border-radius: var(--radius);
        background: var(--color-page-background);
        color: var(--color-text);
        box-shadow: var(--reason-shadow);
      }

      fieldset {
        display: grid;
        gap: var(--gap-1);
        margin: 0;
        padding: 0;
        border: 0;
      }

      legend {
        padding: 0 0 var(--gap-1);
        font-weight: 600;
      }

      label {
        display: flex;
        align-items: center;
        gap: var(--gap-2);
        white-space: nowrap;
      }
    </style>
  </template>
}
