// The keys and the open and close behaviour of the Paused screen (Paused.ts): ↑ ↓ move, ← → move along the utility line,
// Esc closes the inner list, then the screen; a press outside closes it.

import { cycleValue, moveFocus } from '../menuNav';
import { menuReturnFocus } from '../state';
import type { Branch } from './pausedView';

/** The focus group of the utility line (the stage after the five rows). */
export const UTIL = 5;

/** The screen's root element. */
interface RootRef {
  readonly current: HTMLDivElement | null;
}

/** What one Esc closes: the open utility list first, then the screen. `null`: nothing is open. */
export function escTarget(layers: { list: boolean; menu: boolean }): 'list' | 'menu' | null {
  if (layers.list) {
    return 'list';
  }
  return layers.menu ? 'menu' : null;
}

/** The HUD's Menu button, which takes focus back when the screen closes. */
export const menuTrigger = (): HTMLElement | null =>
  document.querySelector<HTMLElement>('.menu > button[aria-label="Menu"]');

/** What the arrow keys move: the screen's root, the time of the last key (a mouse hover waits after it) and the focused group. */
export interface NavCtx {
  readonly root: RootRef;
  readonly lastKey: { current: number | null };
  readonly setAt: (g: number) => void;
}

const NAV_KEYS = new Set(['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End']);

const all = (root: RootRef, sel: string) => [...(root.current?.querySelectorAll<HTMLElement>(sel) ?? [])];

/** Inside an open list, ↑ ↓ move along it. */
function moveInList(e: KeyboardEvent, active: HTMLElement, n: NavCtx): void {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') {
    return;
  }
  const list = all(n.root, '.pl-sub-item');
  const next = moveFocus(list.length, list.indexOf(active), e.key);
  e.preventDefault();
  list[next]?.focus();
}

/** ← → move between the utility buttons, and the chip moves to the utility line. */
function moveAlongUtils(e: KeyboardEvent, active: HTMLElement | null, n: NavCtx): void {
  const list = all(n.root, '.pl-util:not(:disabled)');
  const i = active ? list.indexOf(active) : -1;
  if (i === -1) {
    return;
  }
  e.preventDefault();
  n.setAt(UTIL);
  list[cycleValue(list.length, i, e.key)]?.focus();
}

/** ↑ ↓ Home End move between the groups: the five rows and the utility line. */
function moveGroups(e: KeyboardEvent, active: HTMLElement | null, n: NavCtx): void {
  const gs = [...new Set(all(n.root, '[data-group]:not(:disabled)').map((el) => Number(el.dataset['group'])))];
  const next = moveFocus(gs.length, gs.indexOf(Number(active?.dataset['group'])), e.key);
  const g = gs[next];
  if (next < 0 || g === undefined) {
    return;
  }
  e.preventDefault();
  n.setAt(g);
  n.root.current?.querySelector<HTMLElement>(`[data-group="${g}"]`)?.focus();
}

/** The key handler of the screen's root. */
export function onPausedKey(e: KeyboardEvent, n: NavCtx): void {
  if (!NAV_KEYS.has(e.key)) {
    return;
  }
  n.lastKey.current = Date.now();
  const el = document.activeElement;
  const active = el instanceof HTMLElement ? el : null;
  if (active?.classList.contains('pl-sub-item') === true) {
    moveInList(e, active, n);
    return;
  }
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    moveAlongUtils(e, active, n);
    return;
  }
  moveGroups(e, active, n);
}

/** What the open screen needs: its root, its focus group, its open list and its close. */
export interface OpenCtx {
  readonly root: RootRef;
  readonly setAt: (g: number) => void;
  readonly branchRef: { current: Branch | null };
  readonly setBranch: (b: Branch | null) => void;
  readonly close: () => void;
}

/** The first row (or the row Settings returned to) takes focus. */
function focusFirst(c: OpenCtx): void {
  const want = menuReturnFocus.peek();
  menuReturnFocus.value = null;
  const list = all(c.root, '.pl-row');
  const first = list.find((el) => want !== null && el.textContent?.includes(want)) ?? list[0];
  first?.focus();
  if (first?.dataset['group'] !== undefined) {
    c.setAt(Number(first.dataset['group']));
  }
}

/** When the screen opens: focus its first row, and close it on Esc or on a press outside. Returns the cleanup. */
export function onPausedOpen(c: OpenCtx): () => void {
  focusFirst(c);
  // A press outside the screen closes it; a press on the HUD speed rail is left to its click (runAt closes the menu in one step).
  const outside = (e: PointerEvent) => {
    const t = e.target;
    const inside = t instanceof Node && c.root.current?.contains(t) === true;
    const onSpeeds = t instanceof Element && t.closest('.speeds') !== null;
    if (c.root.current !== null && !inside && !onSpeeds) {
      c.close();
    }
  };
  const key = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') {
      return;
    }
    e.preventDefault();
    const inner = c.branchRef.current;
    if (escTarget({ list: inner !== null, menu: true }) === 'list') {
      c.setBranch(null);
      c.root.current?.querySelector<HTMLElement>(`.pl-util[aria-controls="pl-${inner}"]`)?.focus();
      return;
    }
    c.close();
    menuTrigger()?.focus();
  };
  document.addEventListener('pointerdown', outside, true);
  globalThis.addEventListener('keydown', key);
  return () => {
    document.removeEventListener('pointerdown', outside, true);
    globalThis.removeEventListener('keydown', key);
  };
}
