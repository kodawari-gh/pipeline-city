// What every part of the layout (layout.ts) shares: the rect type, the art's PRNG and the measures more than one part uses.

import type * as boardlayout from './boardlayout';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const EMPTY: Rect = { x: 0, y: 0, w: 0, h: 0 };

/** Deterministic PRNG (mulberry32). The board art is the same on every load. */
export function rng(seed: number): () => number {
  /* oxlint-disable unicorn/prefer-math-trunc -- `| 0` wraps to int32, Math.trunc does not */
  let state = seed | 0;
  return () => {
    state = (state + 0x6d_2b_79_f5) | 0;
    /* oxlint-enable unicorn/prefer-math-trunc */
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

export const BOARD_SEED = 1337;

/** Rear wall thickness (its outer face is the rear I/O plate's west edge: the connectors and the expansion brackets pass through it). */
export const WALL_T = 170;
/** The cable gutter is this much wider than it was with one PCIe socket: room for four PCIe leads next to the 24-pin and the 8-pin. */
export const GUTTER_EXTRA = 330;
/** How much deeper each case's basement is than the old 59 mm one: room for its supply's height on the floor's rubber strips, under the shroud. */
export const BASE_GROW = [350, 350, 800, 800];
/** A top fan's frame thickness (a 25 mm fan), which every fan mount of a case shares (see `fanLen`). */
export const TOP_FAN_T = 575;

/** What the parts of the layout are placed against (`setLayoutTier`). */
export interface TierFrame {
  /** The board's geometry, and the geometry of the biggest board the case holds. */
  g: boardlayout.TierGeo;
  cg: boardlayout.TierGeo;
  /** The east and south edges of the case's board area. */
  east: number;
  south: number;
}
