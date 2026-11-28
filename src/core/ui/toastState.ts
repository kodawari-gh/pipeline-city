// Hint toasts. Which hints were shown is kept per viewer. `state.ts` re-exports it.

import { effect, signal } from '@preact/signals';
import { snapshot } from '../../app/store';
import * as logic from './logic';
import { tutorialStepActive } from './tutorialState';
import { readStore, writeStore } from './viewerStore';

const HINTS_KEY = 'pipeline-city.hints';

function loadSeen(): Set<string> {
  try {
    const v: unknown = JSON.parse(readStore(HINTS_KEY) ?? '[]');
    return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}
const seen = loadSeen();
/** At most MAX_TOASTS are visible; the rest wait in `queued` and appear as the visible ones go away. */
export const toasts = signal<logic.Hint[]>([]);
const queued = signal<logic.Hint[]>([]);
const TOAST_MS = 8000;

function pump(visible: logic.Hint[], queue: logic.Hint[]): void {
  const r = logic.fillToasts(visible, queue);
  for (const t of r.visible) {
    if (!visible.includes(t)) {
      setTimeout(() => {
        dismissToast(t.id);
      }, TOAST_MS);
    }
  }
  toasts.value = r.visible;
  queued.value = r.queue;
}

export function dismissToast(id: string): void {
  pump(
    toasts.value.filter((t) => t.id !== id),
    queued.value,
  );
}

function showHint(h: logic.Hint): void {
  seen.add(h.id);
  writeStore(HINTS_KEY, JSON.stringify([...seen]));
  pump(toasts.value, [...queued.value, h]);
}

/** Forget which hints were shown (the menu's "Show hints again"). */
export function resetHints(): void {
  seen.clear();
  writeStore(HINTS_KEY, '[]');
}

effect(() => {
  const s = snapshot.value;
  if (!s) {
    return;
  }
  // Hints wait while a tutorial step is active: the card is the one thing to read then.
  if (tutorialStepActive(s)) {
    return;
  }
  for (const h of logic.newHints(s, seen)) {
    showHint(h);
  }
});
