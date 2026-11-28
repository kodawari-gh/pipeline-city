// Holds on the clock (SPEC §9), and the menu family. A hold stops the clock while it lasts: a level-up popup, a tutorial popup, or
// the menu family. The player cannot lift a hold from the HUD. The last hold to close resumes the clock at the speed it ran at,
// unless the player had paused first (then the clock was not running when the holds began, and nothing resumes).
// `state.ts` re-exports it.

import { batch, computed, effect, signal } from '@preact/signals';
import { lastRunSpeed, setSpeed, speed } from '../../app/store';
import type { Speed } from '../../worker/protocol';
import { controlsOpen, gameMenuOpen, settingsFrom, settingsOpen } from './panelState';

export type Hold = 'levelUp' | 'tutorial' | 'menu';
const holds = new Set<Hold>();
/** True when the clock was running when the first hold came: the last release resumes it. */
let resumeOnRelease = false;
/** True while any hold stops the clock: the HUD rail shows "Held" and no resume hint. */
export const holdActive = signal(false);
/** The hold that counts for sound: the level-up popup outranks the tutorial popup, which outranks the menu family. */
export const holdTop = signal<Hold | null>(null);
const HOLD_RANK: readonly Hold[] = ['levelUp', 'tutorial', 'menu'];
const syncHold = (): void => {
  holdActive.value = holds.size > 0;
  holdTop.value = HOLD_RANK.find((h) => holds.has(h)) ?? null;
};

export function setHold(h: Hold, on: boolean): void {
  if (on) {
    if (holds.has(h)) {
      return;
    }
    if (holds.size === 0 && speed.peek() !== 0) {
      resumeOnRelease = true;
      setSpeed(0);
    }
    holds.add(h);
  } else {
    if (!holds.delete(h)) {
      return;
    }
    if (holds.size === 0) {
      if (resumeOnRelease && speed.peek() === 0) {
        setSpeed(lastRunSpeed.peek());
      }
      resumeOnRelease = false;
    }
  }
  syncHold();
}

/** Leaving a game: drop every hold without resuming (SPEC §9.5). */
export function clearHolds(): void {
  holds.clear();
  resumeOnRelease = false;
  syncHold();
}

/** Controls opened from the menu: the menu family stays one holder while Controls is open (SPEC §9.3). */
export const controlsFromMenu = signal(false);
/** The menu row that gets focus when Paused shows again (Back from Settings or Controls returns to its row, SPEC §10). */
export const menuReturnFocus = signal<string | null>(null);

/**
 * A speed picked in the HUD rail. It closes the menu family (SPEC §9.4) and runs at that speed in one step, so the clock resumes once, with no
 * second toggle. A popup still holding the clock keeps it stopped: the speed is kept for its release.
 */
export function runAt(s: Speed): void {
  batch(() => {
    gameMenuOpen.value = false;
    if (controlsFromMenu.peek()) {
      controlsOpen.value = false;
    }
    holds.delete('menu');
    if (holds.size > 0) {
      lastRunSpeed.value = s;
      syncHold();
      return;
    }
    resumeOnRelease = false;
    syncHold();
    setSpeed(s);
  });
}

export function openControlsFromMenu(): void {
  batch(() => {
    controlsFromMenu.value = true;
    menuReturnFocus.value = 'Controls';
    controlsOpen.value = true;
    gameMenuOpen.value = false;
  });
}
/** Close Controls. Opened from the menu, the menu shows again: its hold never lets go in between (the clock stays stopped). */
export function closeControls(): void {
  batch(() => {
    const back = controlsFromMenu.peek();
    controlsOpen.value = false;
    if (back) {
      gameMenuOpen.value = true;
    }
  });
}
effect(() => {
  if (!controlsOpen.value) {
    controlsFromMenu.value = false;
  }
});
const menuFamily = computed(
  () =>
    gameMenuOpen.value ||
    (settingsOpen.value && settingsFrom.value === 'paused') ||
    (controlsOpen.value && controlsFromMenu.value),
);
effect(() => {
  setHold('menu', menuFamily.value);
});

/** A tutorial popup (the welcome, the next-lesson offer) holds the clock while it is open, like the level-up. */
export function pauseForTutorialPopup(open: boolean): void {
  setHold('tutorial', open);
}
