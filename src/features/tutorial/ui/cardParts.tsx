// The parts of the step card around its dialogue: the head, the meter and the buttons.

import { finishTutorial, skipTutorial, startTutorial } from '@/core/ui/state';
import type { VNode } from 'preact';

export function CardHead({
  label,
  offscreen,
  showMe,
}: {
  label: string;
  offscreen: boolean;
  showMe: () => void;
}): VNode {
  return (
    <div class="thead">
      <span class="mute">{label}</span>
      <span class="tbtns">
        {offscreen && (
          <button
            type="button"
            class="link"
            data-cue="ui_click"
            onClick={showMe}
            title="Fly the camera to what this step is about"
          >
            Show me
          </button>
        )}
        <button
          type="button"
          class="link"
          data-cue="ui_back"
          onClick={skipTutorial}
          title="Hide the tutorial. Replay it from the menu."
        >
          Skip
        </button>
      </span>
    </div>
  );
}

export function Meter({ pct, label }: { pct: number; label: string }): VNode {
  return (
    <div
      class="tmeter"
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a meter drawn with a span and its fill, not a picture file
      role="progressbar"
      aria-valuenow={Math.round(pct)}
      aria-valuemin={0}
      aria-valuemax={100}
      title={`Client base ${label}`}
    >
      <span class="tbar">
        <i style={{ width: `${pct}%` }} />
      </span>
      <span class="mute">{label}</span>
    </div>
  );
}

/** The welcome and the last card have a button; the other steps wait for the player's actions. */
export function CardActions({ id }: { id: string }): VNode | null {
  if (id !== 'welcome' && id !== 'done') {
    return null;
  }
  return (
    <div class="pactions">
      <button
        type="button"
        class="primary"
        data-cue="ui_confirm"
        onClick={id === 'welcome' ? startTutorial : finishTutorial}
      >
        {id === 'welcome' ? 'Next' : 'Got it'}
      </button>
    </div>
  );
}
