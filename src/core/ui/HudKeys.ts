// The HUD's keys: Space (pause), Esc (menu) and ? (controls). Both components show nothing.

import { useEffect } from 'preact/hooks';
import { selected } from '../../app/hover';
import { dragging } from '../../app/interaction';
import { togglePause } from '../../app/store';
import { closeControls, controlsOpen, gameMenuOpen, holdActive } from './state';

/** The key went to a field that takes text (or a value): the HUD leaves it there. */
function typing(e: KeyboardEvent): boolean {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a key's target is an element, or nothing
  const t = e.target as HTMLElement | null;
  return Boolean(t && (t.isContentEditable || /^(?:INPUT|TEXTAREA|SELECT)$/u.test(t.tagName)));
}

/** Space pauses and resumes. It leaves text fields and sliders alone, and an open dialog keeps Space for its own buttons. */
export function PauseKey(): null {
  useEffect(() => {
    const mine = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.ctrlKey || e.metaKey || e.altKey) {
        return false;
      }
      if (typing(e)) {
        return false;
      }
      return !document.querySelector('.modal-back, .ng-back, .pl-menu.paused, .pl-menu.settings');
    };
    const down = (e: KeyboardEvent) => {
      if (!mine(e)) {
        return;
      }
      e.preventDefault();
      if (e.repeat) {
        return;
      }
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the focused element of an HTML page
      (document.activeElement as HTMLElement | null)?.blur?.(); // a focused button would also take the Space as a press
      if (!holdActive.peek()) {
        togglePause();
      }
    };
    const up = (e: KeyboardEvent) => {
      if (mine(e)) {
        e.preventDefault();
      }
    };
    globalThis.window.addEventListener('keydown', down);
    globalThis.window.addEventListener('keyup', up);
    return () => {
      globalThis.window.removeEventListener('keydown', down);
      globalThis.window.removeEventListener('keyup', up);
    };
  }, []);
  // (no pause pill: the speed rail shows the paused state)
  return null;
}

/**
 * Esc opens the menu when nothing else is open to take it: an open dialog, a picked part's card or a drag keeps Esc for itself. The menu is the game's
 * pause screen, with the way back to the main menu. ? shows the controls.
 */
export function MenuKeys(): null {
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.defaultPrevented) {
        return;
      }
      if (typing(e)) {
        return;
      }
      const taken = document.querySelector('[role="dialog"], [role="alertdialog"], .pl-menu.paused') !== null;
      if (e.key === '?') {
        if (taken && !controlsOpen.peek()) {
          return;
        }
        e.preventDefault();
        if (controlsOpen.peek()) {
          closeControls();
        } else {
          controlsOpen.value = true;
        }
      } else if (e.key === 'Escape' && !taken && (selected.peek() ?? '') === '' && !dragging.peek()) {
        gameMenuOpen.value = true;
      }
    };
    globalThis.window.addEventListener('keydown', down);
    return () => {
      globalThis.window.removeEventListener('keydown', down);
    };
  }, []);
  return null;
}
