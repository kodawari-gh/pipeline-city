// The HUD's inset reporter: how much of the screen the top bar and the side cards cover (the board camera frames the rest).

import { useEffect } from 'preact/hooks';
import { viewInset } from '../../app/hover';

interface Inset {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/** The space the part shelf took last, and on which side. */
interface Shelf {
  side: 'bottom' | 'right';
  v: number;
}

interface Screen {
  width: number;
  height: number;
  gap: number;
}

const bottomOf = (els: HTMLElement[]): number => Math.max(0, ...els.map((t) => t.getBoundingClientRect().bottom));

/** Sets the HUD's `--bar-h` and `--tabs-h` from the top bar's tabs and returns the top inset (0 with no tabs). */
function measureTopBar(hud: HTMLElement | null, gap: number): number {
  // The edge tabs (`.hud-side`) are the HUD's boxes: the bar itself spans the screen, so it is not measured.
  const tabs = [...document.querySelectorAll<HTMLElement>('.hud-side')];
  const sideTabs = tabs.filter((t) => !t.classList.contains('hud-center'));
  // the top-centre tab sits under the side tabs on a narrow screen (its top is the bar's bottom plus a gap)
  if (sideTabs.length > 0) {
    hud?.style.setProperty('--bar-h', `${bottomOf(sideTabs)}px`);
  }
  // `--tabs-h`: the bottom of the whole top bar (the phone's level row included), for a card that opens under it
  if (tabs.length > 0) {
    hud?.style.setProperty('--tabs-h', `${bottomOf(tabs)}px`);
    return Math.ceil(bottomOf(tabs) + gap);
  }
  return 0;
}

/** A card at the side of the screen (tall and narrow), not under it. */
const atSide = (r: DOMRect, { width, height }: Screen): boolean => r.height > height * 0.5 && r.width < width * 0.5;

const bottomCover = (r: DOMRect, { height, gap }: Screen): number => Math.ceil(height - r.top + gap);

const rightCover = (r: DOMRect, { width, gap }: Screen): number => Math.ceil(width - r.left + gap);

function shelfSpace(r: DOMRect, screen: Screen): Shelf {
  return atSide(r, screen)
    ? { side: 'right', v: rightCover(r, screen) }
    : { side: 'bottom', v: bottomCover(r, screen) };
}

/** Widens `next` by what a card (not the part shelf) covers. */
function coverCard(next: Inset, r: DOMRect, screen: Screen): void {
  if (!atSide(r, screen)) {
    next.bottom = Math.max(next.bottom, bottomCover(r, screen));
  } else if (r.left + r.width / 2 < screen.width / 2) {
    next.left = Math.max(next.left, Math.ceil(r.right + screen.gap));
  } else {
    next.right = Math.max(next.right, rightCover(r, screen));
  }
}

/** Widens `next` by every card on screen. Returns the shelf space to remember (null when there is no shelf). */
function coverCards(next: Inset, screen: Screen, kept: Shelf | null): Shelf | null {
  let invKept = kept;
  let invSeen = false;
  for (const el of document.querySelectorAll('.dock, .inv, .invbar, .tut')) {
    const r = el.getBoundingClientRect();
    if (r.width === 0) {
      continue;
    }
    if (el.classList.contains('invbar')) {
      next.bottom = Math.max(next.bottom, bottomCover(r, screen));
    } else if (el.classList.contains('inv')) {
      invSeen = true;
      if (!el.classList.contains('away')) {
        invKept = shelfSpace(r, screen);
      }
      if (invKept) {
        next[invKept.side] = Math.max(next[invKept.side], invKept.v);
      }
    } else {
      coverCard(next, r, screen);
    }
  }
  return invSeen ? invKept : null;
}

function publishInset(next: Inset): void {
  const cur = viewInset.peek();
  if (cur.top !== next.top || cur.right !== next.right || cur.bottom !== next.bottom || cur.left !== next.left) {
    viewInset.value = next;
  }
}

/** Measures now and on every change of the HUD's contents or the window's size. Returns the cleanup. */
function watchInsets(): () => void {
  const hud = document.querySelector<HTMLElement>('#hud');
  // The shelf's reserved space is remembered while it is slid away during a drag: the camera must not re-frame
  // under the pointer mid-drag. The part is hidden, the space is kept.
  let invKept: Shelf | null = null;
  const measure = (): void => {
    // oxlint-disable-next-line unicorn/prefer-number-coercion -- the size ends in "px", which `Number` reads as NaN
    const gap = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) * 0.5;
    const screen: Screen = { width: window.innerWidth, height: window.innerHeight, gap };
    const next: Inset = { top: measureTopBar(hud, gap), right: 0, bottom: 0, left: 0 };
    invKept = coverCards(next, screen, invKept);
    publishInset(next);
  };
  measure();
  const mo = hud ? new MutationObserver(measure) : null;
  // `style` too: the tutorial card's height is set in its style (its fit), and the picker moves by its style.
  if (hud) {
    mo?.observe(hud, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] });
  }
  window.addEventListener('resize', measure);
  return () => {
    mo?.disconnect();
    window.removeEventListener('resize', measure);
  };
}

/**
 * Tells the board camera how much of the screen the bar and the side cards cover, so the overview frames the board in
 * the free area. Re-measured whenever the HUD's contents change (a card opens, the tutorial moves on, a toast appears).
 */
export function InsetReporter(): null {
  useEffect(watchInsets, []);
  return null;
}
