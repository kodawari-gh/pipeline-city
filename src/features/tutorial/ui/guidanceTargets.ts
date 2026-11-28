// Where the tutorial's target ids are on screen: a world object, a HUD readout, an inventory tile (see useGuidance.ts).

import { viewInset } from '@/app/hover';
import { anchorOf, hasTarget } from './anchor';
import type { Target } from './guidanceTypes';
import * as place from '@/core/ui/place';

/** Screen rect of a DOM element, in the same shape as an anchor. */
export const domRect = (el: Element | null): place.Rect | null => {
  if (!el) {
    return null;
  }
  const r = el.getBoundingClientRect();
  return r.width > 0 ? { x: r.left, y: r.top, w: r.width, h: r.height } : null;
};

/** Is `id` something the camera can fly to (a world id, not an inventory tile or the HUD button)? */
const isWorldId = (id: string) =>
  id !== 'inventory' && !id.startsWith('inv:') && !id.startsWith('buy:') && !id.startsWith('hud:');

/** The first target the camera can fly to. */
export const flightTarget = (targets: string[]): string | undefined =>
  targets.find((t) => isWorldId(t) && hasTarget(t));

/** Screen rect of a world object that is on screen now. */
const visibleRect = (id: string): place.Rect | null => {
  const a = anchorOf(id);
  return a?.visible === true ? { x: a.x, y: a.y, w: a.w, h: a.h } : null;
};

const tileRect = (target: string): place.Rect | null => {
  const id = CSS.escape(target.slice(4));
  return domRect(document.querySelector(`[data-inv~="${id}"]`));
};

function worldTarget(targets: string[]): Target | null {
  for (const t of targets) {
    const rect = isWorldId(t) ? visibleRect(t) : null;
    if (rect) {
      return { rect, world: t };
    }
  }
  return null;
}

function hudTarget(targets: string[]): Target | null {
  for (const t of targets) {
    const rect = t.startsWith('hud:') ? domRect(document.querySelector(`[data-hud="${t.slice(4)}"]`)) : null;
    if (rect) {
      return { rect, world: null, hud: true };
    }
  }
  return null;
}

/** The first inventory tile on screen, else the HUD's inventory button. */
function inventoryTarget(targets: string[]): Target | null {
  for (const t of targets) {
    const rect = t.startsWith('inv:') ? tileRect(t) : null;
    if (rect) {
      return { rect, world: null };
    }
  }
  if (targets.includes('inventory') || targets.some((t) => t.startsWith('inv:'))) {
    const rect = domRect(document.querySelector('.invbtn'));
    if (rect) {
      return { rect, world: null };
    }
  }
  return null;
}

/**
 * What the tutorial points at right now: the first world target that is on screen, else the first HUD readout, else the
 * first inventory tile, else the HUD's inventory button.
 */
export const resolveTarget = (targets: string[]): Target | null =>
  worldTarget(targets) ?? hudTarget(targets) ?? inventoryTarget(targets);

/**
 * Where a drag step goes from and to, for the idle demonstration: a shelf tile to its world target, or a key to the USB port.
 * Null for steps that are not drags (clicks, waits, cables).
 */
export function ghostPath(targets: string[]): { from: place.Rect; to: place.Rect } | null {
  const world = targets.find((t) => isWorldId(t) && !t.startsWith('key:') && !t.startsWith('cable.'));
  const tile = targets.find((t) => t.startsWith('inv:'));
  if (tile !== undefined && world !== undefined) {
    const from = tileRect(tile);
    const to = visibleRect(world);
    if (from && to) {
      return { from, to };
    }
  }
  const key = targets.find((t) => t.startsWith('key:'));
  if (key !== undefined) {
    const from = visibleRect(key);
    const to = visibleRect('usb');
    if (from && to) {
      return { from, to };
    }
  }
  return null;
}

/** The free area of the screen (the canvas minus the UI inset), client px. */
const freeRect = (): place.Rect => {
  const i = viewInset.peek();
  return { x: i.left, y: i.top, w: window.innerWidth - i.left - i.right, h: window.innerHeight - i.top - i.bottom };
};

/** True when the world object is comfortably inside the part of the screen the panels leave free. */
export const isInView = (world: string): boolean => {
  const a = anchorOf(world);
  return a?.visible === true && place.comfortablyVisible(a, freeRect());
};
