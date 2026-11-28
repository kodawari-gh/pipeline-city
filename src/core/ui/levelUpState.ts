// The level-up popup (per viewer): a modal over everything that waits for the player to press Next (`Levels.tsx`). `state.ts`
// re-exports it.

import { effect, signal } from '@preact/signals';
import { snapshot } from '../../app/store';
import * as levelui from '../../features/economy/ui/progress/levelui';
import { clearHolds, setHold } from './holdState';
import { readStore, writeStore } from './viewerStore';

const SEEN_KEY = 'pipeline-city.seenLevel';
function loadSeenLevel(): number | null {
  const v = Number(readStore(SEEN_KEY));
  return Number.isInteger(v) && v >= 1 ? v : null;
}
let seenLevel: number | null = loadSeenLevel();
export const levelUp = signal<levelui.Celebration | null>(null);

export function dismissLevelUp(): void {
  levelUp.value = null;
  setHold('levelUp', false);
}

effect(() => {
  const s = snapshot.value;
  if (!s) {
    clearHolds();
    dismissLevelUp();
    return;
  }
  const owed = levelui.celebrationFor(s, seenLevel);
  if (owed && !levelUp.peek()) {
    levelUp.value = owed;
    setHold('levelUp', true);
    seenLevel = owed.level;
    writeStore(SEEN_KEY, String(seenLevel));
    return;
  }
  // Otherwise follow the level (a load, a new game).
  if (!owed) {
    const next = levelui.reconcileSeen(s, seenLevel);
    if (next !== seenLevel) {
      seenLevel = next;
      writeStore(SEEN_KEY, String(next));
    }
  }
});
