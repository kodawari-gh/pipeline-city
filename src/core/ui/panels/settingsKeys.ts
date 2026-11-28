// The Settings screen's focus, keys and peek. `Settings.tsx` draws the screen.
import type { RefObject } from 'preact';
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import { closeSettings } from '../state';
import * as settingsnav from './settingsnav';

/** What the keys need from the open screen. */
export interface KeyContext {
  tab: number;
  row: number;
  rowCount: number;
  focusTab: (i: number) => void;
  focusRow: (i: number) => void;
  selectTab: (i: number) => void;
  setRow: (i: number) => void;
  changeRow: (i: number, dir: 1 | -1) => void;
}

/** What the keys ask of the element they come from. */
type KeyTarget = Pick<HTMLElement, 'getAttribute' | 'closest'>;

const isTarget = (t: unknown): t is KeyTarget => typeof t === 'object' && t !== null && 'closest' in t;
const isNode = (t: unknown): t is Node => typeof t === 'object' && t !== null && 'nodeType' in t;
const isFocusable = (t: unknown): t is HTMLElement => typeof t === 'object' && t !== null && 'focus' in t;

/** On the opening: focuses the rail. Closing gives the focus back to what had it. */
export function useOpening(root: { readonly current: HTMLElement | null }, focusRail: () => void): void {
  useLayoutEffect(() => {
    const before: unknown = document.activeElement;
    focusRail();
    // (Escape with the focus outside the screen still closes it)
    const onKey = (e: KeyboardEvent): void => {
      const inside = isNode(e.target) && (root.current?.contains(e.target) ?? false);
      if (e.key === 'Escape' && !inside) {
        closeSettings();
      }
    };
    globalThis.window.addEventListener('keydown', onKey);
    return () => {
      globalThis.window.removeEventListener('keydown', onKey);
      if (isFocusable(before) && document.contains(before)) {
        before.focus();
      }
    };
    // (runs once per opening)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

/** Peek lasts while the pointer, or Space or Enter, is held: any release ends it, also one outside the screen. */
export function usePeekRelease(peek: boolean, setPeek: (next: (held: boolean) => boolean) => void): void {
  useEffect(() => {
    if (!peek) {
      return () => {
        // (nothing is listening)
      };
    }
    const onEnd = (e: Event): void => {
      const release: settingsnav.PeekEvent =
        'key' in e && typeof e.key === 'string' ? { type: e.type, key: e.key } : { type: e.type };
      setPeek((held) => settingsnav.peekHeld(held, release));
    };
    const names = ['pointerup', 'pointercancel', 'blur', 'keyup'];
    for (const n of names) {
      globalThis.window.addEventListener(n, onEnd);
    }
    return () => {
      for (const n of names) {
        globalThis.window.removeEventListener(n, onEnd);
      }
    };
  }, [peek, setPeek]);
}

/** The screen's root element, and the way to focus its `i`-th tab or row. */
export function useScreenFocus(): Pick<KeyContext, 'focusTab' | 'focusRow'> & {
  root: RefObject<HTMLDivElement | null>;
} {
  const root = useRef<HTMLDivElement>(null);
  const focusNth = (selector: string, i: number): void => {
    [...(root.current?.querySelectorAll<HTMLElement>(selector) ?? [])][i]?.focus();
  };
  return {
    root,
    focusTab: (i) => {
      focusNth('[role="tab"]', i);
    },
    focusRow: (i) => {
      focusNth('[data-row]', i);
    },
  };
}

/** A key on the rail: ← → Home End move between the tabs, ↓ goes to the row. */
function railKey(e: KeyboardEvent, at: KeyContext): void {
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    at.focusRow(at.row);
    return;
  }
  const to = settingsnav.railMove({ at: at.tab, count: settingsnav.SETTINGS_TABS.length }, e.key, true);
  if (to === at.tab) {
    return;
  }
  e.preventDefault();
  at.selectTab(to);
  at.focusTab(to);
}

/** A key on row `i`: ↑ ↓ Home End move between the rows (↑ on the first goes to the rail), ← → change its value. */
function rowKey(e: KeyboardEvent, i: number, at: KeyContext): void {
  const k = e.key;
  if (k === 'ArrowUp' && i === 0) {
    e.preventDefault();
    at.focusTab(at.tab);
    return;
  }
  if (k === 'ArrowUp' || k === 'ArrowDown' || k === 'Home' || k === 'End') {
    e.preventDefault();
    const to = settingsnav.rowMove(at.rowCount, i, k);
    at.setRow(to);
    at.focusRow(to);
  } else if (k === 'ArrowLeft' || k === 'ArrowRight') {
    e.preventDefault();
    at.setRow(i);
    at.changeRow(i, k === 'ArrowRight' ? 1 : -1);
  }
}

/** A key inside the screen: Esc closes it; the rest goes to the rail or to a row. */
export function settingsKeyDown(e: KeyboardEvent, at: KeyContext): void {
  e.stopPropagation();
  if (e.key === 'Escape') {
    e.preventDefault();
    closeSettings();
    return;
  }
  const t: unknown = e.target;
  if (!isTarget(t)) {
    return;
  }
  if (t.getAttribute('role') === 'tab') {
    railKey(e, at);
    return;
  }
  const host = t.closest<HTMLElement>('[data-row]');
  if (host) {
    rowKey(e, Number(host.dataset['row']), at);
  }
}
