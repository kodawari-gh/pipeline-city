import { cycleValue, moveFocus } from '../menuNav';

// The keys and the focus of the Main menu's spine. Keys: ↑ ↓ move between rows, ← → move between the utility buttons, Enter opens.

/** What the keys act on: the menu's element, its utility group and the setter of the chosen group. */
export interface Spine {
  root: { current: HTMLDivElement | null };
  utilGroup: number;
  setAt: (g: number) => void;
}

// The enabled groups in order: a row is its own group, the utility line is one group of its buttons.
const enabledIn = (root: Spine['root'], selector: string) => [
  ...(root.current?.querySelectorAll<HTMLElement>(`${selector}:not(:disabled)`) ?? []),
];
export const groupsIn = (root: Spine['root']): number[] => [
  ...new Set(enabledIn(root, '[data-group]').map((el) => Number(el.dataset['group']))),
];
export const focusGroup = (root: Spine['root'], g: number): void => {
  root.current?.querySelector<HTMLElement>(`[data-group="${g}"]`)?.focus();
};

/** ← → change the utility button that has focus. The key moves the chip to the utility line itself, past the hold-off. */
function sideKey(spine: Spine, e: KeyboardEvent, active: HTMLElement | null) {
  const list = enabledIn(spine.root, '.pl-util');
  const i = active === null ? -1 : list.indexOf(active);
  if (i === -1) {
    return;
  }
  e.preventDefault();
  spine.setAt(spine.utilGroup);
  list[cycleValue(list.length, i, e.key)]?.focus();
}

// By shape, not `instanceof`: the node tests have no DOM classes.
const isHtml = (el: Element | null): el is HTMLElement => el !== null && 'dataset' in el;

/** An arrow, Home or End on the menu. */
export function menuKey(spine: Spine, e: KeyboardEvent): void {
  const focused = document.activeElement;
  const active = isHtml(focused) ? focused : null;
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    sideKey(spine, e, active);
    return;
  }
  const gs = groupsIn(spine.root);
  const next = moveFocus(gs.length, gs.indexOf(Number(active?.dataset['group'])), e.key);
  const g = gs[next];
  if (g === undefined) {
    return;
  }
  e.preventDefault();
  spine.setAt(g);
  focusGroup(spine.root, g);
}
