// How the Settings screen changes a row's value: by a key step, or from the pointer's place on a slider's track.
import { playCue } from '@/app/audio/engine';
import { must } from '@/core/sim/must';
import { cycleValue } from '../menuNav';
import type * as settingsRows from './settingsRows';

/** Sets a slider's value, with its tick (`Settings.tsx`). */
type SlideTo = (r: settingsRows.SlideRow, v: number) => void;

/** The value a slider takes for a step, rounded to 0.01 and kept in its range. */
const stepped = (r: settingsRows.SlideRow, dir: 1 | -1): number =>
  Math.min(r.max, Math.max(r.min, Math.round((r.value + dir * r.step) * 100) / 100));

/** Moves the row's value for ← (-1) or → (1). Action rows take no value. */
export function change(r: settingsRows.Row, dir: 1 | -1, slideTo: SlideTo): void {
  if (r.kind === 'pick') {
    const at = r.options.findIndex(([id]) => id === r.value);
    const next = cycleValue(r.options.length, at, dir > 0 ? 'ArrowRight' : 'ArrowLeft');
    r.set(must(r.options[next], `option of ${r.key}`)[0]);
    playCue('ui_value_change');
  } else if (r.kind === 'slide') {
    slideTo(r, stepped(r, dir));
  }
}

/** The value a slider takes for the pointer's place on its track. */
export function seekValue(r: settingsRows.SlideRow, track: HTMLElement, x: number): number {
  const rect = track.getBoundingClientRect();
  const f = rect.width > 0 ? Math.min(1, Math.max(0, (x - rect.left) / rect.width)) : 0;
  const raw = r.min + f * (r.max - r.min);
  const snapped = Math.round(raw / r.step) * r.step;
  return Math.min(r.max, Math.max(r.min, snapped));
}
