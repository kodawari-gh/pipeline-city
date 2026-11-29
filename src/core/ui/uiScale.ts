// UI size: it multiplies the root font size (docs/UI.md "Scaling"). `state.ts` re-exports it.

import { effect, signal } from '@preact/signals';
import { readStore, writeStore } from './viewerStore';

const SCALE_KEY = 'pipeline-city.uiScale';

export const UI_SCALE_MIN = 0.8;
export const UI_SCALE_MAX = 1.5;
export const clampScale = (v: number): number => {
  const stepped = Math.round(v * 20) / 20;
  return Number.isFinite(v) ? Math.min(UI_SCALE_MAX, Math.max(UI_SCALE_MIN, stepped)) : 1;
};
const storedScale = Number(readStore(SCALE_KEY) ?? 1);
export const uiScale = signal<number>(clampScale(storedScale));
// (no page in the node test run: the root is touched only when the document has one)
effect(() => {
  if (typeof document !== 'undefined') {
    document.documentElement?.style.setProperty('--ui-scale', String(uiScale.value));
  }
});
export function setUiScale(v: number): void {
  uiScale.value = clampScale(v);
  writeStore(SCALE_KEY, String(uiScale.value));
}
