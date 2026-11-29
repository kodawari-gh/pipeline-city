// The HUD's speed rail: pause, the slow-motion switch and the speed steps.

import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import { lastRunSpeed, speed, toggleZoomSlow, togglePause, zoomSlowOn } from '../../app/store';
import { SPEEDS } from '../../worker/protocol';
import { Icon } from './kit/Icons';
import { holdActive, runAt } from './state';

/** What the player reads: the sim's ticks per second over 4 (4 ticks a second is the designed pace, "1x"). */
const speedLabel = (s: number): string => `${s / 4}x`;
const speedTitle = (s: number): string => `Run at ${speedLabel(s)}`;
const runSteps = SPEEDS.filter((x) => x !== 0);
const stepNumbers: readonly number[] = runSteps;
/** The next step of the rail after speed `v`, back to the first one after the last. */
const nextSpeed = (v: number): (typeof SPEEDS)[number] => runSteps[(stepNumbers.indexOf(v) + 1) % runSteps.length] ?? 0;
/** The phone layout (the same breakpoint as ui.css): the rail shows only the current step there. */
const phoneLayout = (): boolean => globalThis.window.matchMedia?.('(max-width: 48em)').matches ?? false;

// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a click's target is an element
const onButton = (e: Event): boolean => Boolean((e.target as Element).closest('button'));

const pauseText = (v: number, held: boolean): { label: string; title: string } => {
  if (v !== 0) {
    return { label: 'Pause', title: 'Pause (Space)' };
  }
  // A hold (popup, menu) cannot be lifted here: the rail says "Held" and no resume hint.
  return held
    ? { label: 'Held', title: 'Held: a popup or the menu holds the clock' }
    : { label: 'Resume', title: 'Resume (Space)' };
};

// The parts below are plain functions, not components: the rail's buttons are direct parts of its tree.

function pauseButton(v: number, held: boolean) {
  const { label, title } = pauseText(v, held);
  return (
    <button
      type="button"
      class="icon pp"
      data-cue="silent"
      aria-label={label}
      title={title}
      aria-pressed={v === 0}
      onClick={() => {
        if (!held) {
          togglePause();
        }
      }}
    >
      <Icon name={v === 0 && !held ? 'play' : 'pause'} size={14} />
      {v === 0 && <span class="pp-state">{held ? 'Held' : 'Paused'}</span>}
    </button>
  );
}

function zoomSlowButton() {
  return (
    <button
      type="button"
      class="icon zs"
      data-cue="ui_click"
      aria-label="Slow down when zoomed in"
      aria-pressed={zoomSlowOn.value}
      title={
        zoomSlowOn.value
          ? 'Slow motion when zoomed in: on (click to turn off)'
          : 'Slow motion when zoomed in: off (click to turn on)'
      }
      onClick={toggleZoomSlow}
    >
      <Icon name="gauge" size={14} />
    </button>
  );
}

interface Rail {
  /** The speed now (0: paused). */
  v: number;
  /** The step the rail shows as current (the last run speed while paused). */
  shown: number;
  held: boolean;
  setOpen: (open: boolean) => void;
}

function speedStep(x: (typeof runSteps)[number], { v, shown, held, setOpen }: Rail) {
  return (
    <button
      key={x}
      type="button"
      data-cue="silent"
      class={shown === x ? 'on' : ''}
      aria-pressed={shown === x && v !== 0}
      title={speedTitle(x)}
      onClick={() => {
        if (!phoneLayout()) {
          runAt(x);
          setOpen(false);
        } else if (!held) {
          runAt(nextSpeed(shown));
        }
      }}
    >
      {speedLabel(x)}
    </button>
  );
}

function speedSteps(rail: Rail) {
  const { shown, held, setOpen } = rail;
  return (
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- the buttons inside take the keys; the group only catches taps on its gaps
    <div
      class="seg speeds"
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a fieldset would change the rail's markup and style
      role="group"
      aria-label="Speed"
      onClick={(e) => {
        // phone: a tap on a step button is handled by that button; a tap on the gap between steps steps here
        if (phoneLayout()) {
          if (!held && !onButton(e)) {
            runAt(nextSpeed(shown));
          }
        }
        // a speed button runs its speed and closes the rail (above): the click that bubbles here must not reopen it
        else if (!onButton(e)) {
          setOpen(true);
        }
      }}
    >
      {runSteps.map((x) => speedStep(x, rail))}
    </div>
  );
}

export function SpeedControl(): JSX.Element {
  const [open, setOpen] = useState(false);
  const v = speed.value,
    shown = v === 0 ? lastRunSpeed.value : v,
    held = holdActive.value;
  return (
    <div
      class={`speedctl ${open ? 'open' : ''}`}
      onMouseLeave={() => {
        setOpen(false);
      }}
    >
      {pauseButton(v, held)}
      {!phoneLayout() && zoomSlowButton()}
      {speedSteps({ v, shown, held, setOpen })}
    </div>
  );
}
