import type { Rect } from './camera';
import { SHAPE_PAD, rectDist, unionRect } from './shapebase';
import type * as base from './shapebase';

// Which of the things on screen is under the pointer (`shape.ts` re-exports it).

/** Something the pointer can pick: a silhouette, or a rectangle (with extra rectangles for a thin thing like a cable). */
export interface Pickable {
  id: string;
  rect: Rect;
  more?: Rect[];
  shape?: base.Shape;
  /** A backdrop (the board, the case): it answers only where nothing else is. */ base?: boolean;
}

/** Where the pointer is: the world point (x, y) and the zoom `z`. */
interface PickAt {
  x: number;
  y: number;
  z: number;
}

/** A target smaller than this on screen (px, its shorter side) is grown to it for the pointer, by at most `MAX_GROW_PX` on each side. */
const MIN_TARGET_PX = 30;
const MAX_GROW_PX = 16;

function pickDist(h: Pickable, x: number, y: number): number {
  if (h.shape) {
    return h.shape.dist(x, y);
  }
  let d = rectDist(h.rect, x, y);
  if (h.more) {
    for (const r of h.more) {
      d = Math.min(d, rectDist(r, x, y));
    }
  }
  return d;
}

/** How far (world units) the pointer may miss a target and still pick it at zoom `z`: nothing for a big one, up to `MAX_GROW_PX` on screen for a small or thin one. */
export function pickReach(h: Pickable, z: number): number {
  const b = h.shape?.bounds ?? h.rect;
  let s = h.shape?.thickness ?? Math.min(b.w, b.h);
  if (h.more) {
    for (const r of h.more) {
      s = Math.min(s, r.w, r.h);
    }
  }
  return Math.min(Math.max(0, (MIN_TARGET_PX / z - s) / 2), MAX_GROW_PX / z, SHAPE_PAD - 20);
}

const pickBounds = (h: Pickable): Rect => h.shape?.bounds ?? (h.more ? unionRect([h.rect, ...h.more]) : h.rect);
/** Whether the middle of `a` is inside `b`. */
const centredIn = (a: Rect, b: Rect) => {
  const x = a.x + a.w / 2,
    y = a.y + a.h / 2;
  return x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
};

/** A target the pointer is on or near: its box and its place in the front-to-back order. */
interface Found {
  id: string;
  b: Rect;
  i: number;
}

/** The nearest of the near misses that may win: any of them when the pointer is `on` no target, else only one in front of that target with its middle inside its box. */
function nearest(near: readonly (Found & { d: number })[], on: Found | null) {
  let best: { id: string; d: number } | null = null;
  for (const n of near) {
    if ((!on || (n.i < on.i && centredIn(n.b, on.b))) && (!best || n.d < best.d)) {
      best = n;
    }
  }
  return best;
}

/**
 * What is under the pointer `at`, `hits` in front-to-back order (`skip` drops the ones that do not count now). The front-most target the point is on
 * wins, except that a small target within its grown reach that sits on that target (its middle is inside that target's box) and in front of it wins instead (a key beside the rack it hangs
 * on, the USB port beside the plate it is set in). Off every target, the nearest one within its reach; then a backdrop the point is on.
 */
export function pick<T extends Pickable>(
  hits: Iterable<T>,
  { x, y, z }: PickAt,
  skip: (h: T) => boolean = () => false,
): string | null {
  let on: Found | null = null,
    back: string | null = null,
    i = -1;
  const near: (Found & { d: number })[] = [];
  for (const h of hits) {
    i++;
    if (skip(h)) {
      continue;
    }
    const d = pickDist(h, x, y);
    if (h.base === true) {
      if (d === 0 && (back ?? '') === '') {
        back = h.id;
      }
      continue;
    }
    if (d === 0) {
      on ??= { id: h.id, b: pickBounds(h), i };
      continue;
    }
    if (d <= pickReach(h, z)) {
      near.push({ id: h.id, b: pickBounds(h), i, d });
    }
  }
  return nearest(near, on)?.id ?? on?.id ?? back;
}
