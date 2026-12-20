import { Button } from "nvp.ui/button";

import FullscreenIcon from "~icons/material-symbols/fullscreen";

import type { TOC } from "@ember/component/template-only";

/**
 * The header is outside the full screen element, so this button only enters.
 * The browser leaves with Escape.
 */
function enter(id: string) {
  void document.getElementById(id)?.requestFullscreen();
}

/**
 * Some browsers, such as Safari on iPhone, have no full screen for elements.
 */
const supported = () => document.fullscreenEnabled;

export const FullscreenButton = <template>
  {{#if (supported)}}
    <Button @tooltip="Full screen (Esc to leave)" @onClick={{fn enter @target}} ...attributes>
      <FullscreenIcon class="icon" aria-hidden="true" />
      <span class="nvp__sr-only">Full screen</span>
    </Button>
  {{/if}}

  <style scoped>
    .icon {
      display: block;
      inline-size: 1.25em;
      block-size: 1.25em;
    }
  </style>
</template> satisfies TOC<{ Element: HTMLButtonElement; Args: { target: string } }>;
