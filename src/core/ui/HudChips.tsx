// The HUD bar's read-outs: reputation, the machine phase chip and the network chip.

import type { JSX } from 'preact';
import type { snapshot } from '../../app/store';
import { netChipOf } from './hudFeatures';
import { lit } from './hudLit';
import { Icon } from './kit/Icons';
import { fmtNum, isOsActivity, statusChip } from './logic';
import { netOpen, toggleNet } from './state';

export function Reputation({ s }: { s: NonNullable<typeof snapshot.value> }): JSX.Element {
  const perMin = s.demandRate * 60;
  return (
    <div
      class={`stat ${lit('reputation')}`}
      data-hud="reputation"
      title={`Reputation ${fmtNum(s.reputation, 2)}: from how fast you answer. Demand ${fmtNum(perMin, 1)} keys a minute.`}
    >
      <Icon name="star" size={14} />
      <span class="value">{fmtNum(s.reputation, 2)}</span>
    </div>
  );
}

/** Machine phase chip: Off, POST, Waiting for key, Loading, Running, Writing, Remove key, Error + reason. */
export function PhaseChip({ s }: { s: NonNullable<typeof snapshot.value> }): JSX.Element {
  const c = statusChip(s);
  // The chip pulses while the OS is doing work; `.paused` on the root stops it when the game is paused.
  return (
    <span
      class={`chip ${c.level} ${isOsActivity(s.phase) ? 'live' : ''}`}
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- the span is the chip the stylesheet shapes; the role makes it the live region
      role="status"
      title={c.title}
    >
      {c.text}
    </span>
  );
}

/** Network chip: appears once a router exists, shows the link speed or why there is none. Opens the network panel. */
export function NetChipButton({ s }: { s: NonNullable<typeof snapshot.value> }): JSX.Element | null {
  const c = netChipOf(s);
  if (!c) {
    return null;
  }
  return (
    <button
      type="button"
      class={`chip ${c.level}`}
      data-cue="ui_click"
      title={c.title}
      aria-pressed={netOpen.value}
      onClick={toggleNet}
    >
      <Icon name={c.icon} size={12} /> {c.text}
    </button>
  );
}
