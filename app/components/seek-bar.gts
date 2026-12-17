import { formatTime } from "#app/utils/time.ts";

import type { TOC } from "@ember/component/template-only";
import type { Player } from "#app/audio/player.ts";

function seekTo(player: Player) {
  return (event: Event) => player.seek(Number((event.target as HTMLInputElement).value));
}

function remaining(player: Player) {
  return `-${formatTime(player.duration - player.currentTime)}`;
}

export const SeekBar: TOC<{
  Element: HTMLDivElement;
  Args: { player: Player; label: string };
}> = <template>
  <div class="seek-bar" ...attributes>
    <span class="time" data-test-elapsed>{{formatTime @player.currentTime}}</span>
    <input
      type="range"
      aria-label={{@label}}
      aria-valuetext="{{formatTime @player.currentTime}} of {{formatTime @player.duration}}"
      min="0"
      max={{@player.duration}}
      step="any"
      value={{@player.currentTime}}
      disabled={{if @player.track false true}}
      {{on "input" (seekTo @player)}}
    />
    <span class="time" data-test-remaining>{{remaining @player}}</span>
  </div>

  <style scoped>
    .seek-bar {
      display: grid;
      grid-template-columns: auto 1fr auto;
      align-items: center;
      gap: var(--gap-2);
    }

    input {
      inline-size: 100%;
      accent-color: var(--color-primary);
    }

    .time {
      font-variant-numeric: tabular-nums;
      font-size: 0.875rem;
      min-inline-size: 3.5em;
    }

    .time:last-child {
      text-align: end;
    }
  </style>
</template>;
