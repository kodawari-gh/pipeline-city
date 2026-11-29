// Where the pages of the RAM map lie on the sticks' chips (ramview.ts and its layers).

import { PAGE, chipContent } from './ramlayout';
import type * as ramlayoutTypes from './ramlayout';
import type { Rect } from '../../board/render/layout/layout';

type ChipSlot = ramlayoutTypes.ChipSlot;

/** The grid a chip's pages lie in, in the world: its content rect and the size of a cell. */
export interface ChipGrid {
  r: Rect;
  cw: number;
  ch: number;
}

/** The cell of a page, in the world: its corner and its size. */
export interface Spot {
  x: number;
  y: number;
  sx: number;
  sy: number;
}

/** The chip whose window holds `addr`. */
export const slotAt = (slots: readonly ChipSlot[], addr: number): ChipSlot | undefined =>
  slots.find((s) => addr >= s.lo && addr < s.hi);

export function gridOf(slot: ChipSlot): ChipGrid {
  const r = chipContent(slot.rect);
  return { r, cw: r.w / slot.tilesX, ch: r.h / slot.tilesY };
}

/** The corner of the cell `off` pages into a chip's window. */
export function cellAt(slot: ChipSlot, { r, cw, ch }: ChipGrid, off: number): { x: number; y: number } {
  return { x: r.x + (off % slot.tilesX) * cw, y: r.y + Math.floor(off / slot.tilesX) * ch };
}

/** The cell (page) that holds `addr`. */
export function pageSpot(slot: ChipSlot, addr: number): Spot {
  const grid = gridOf(slot);
  return { ...cellAt(slot, grid, Math.floor((addr - slot.lo) / PAGE)), sx: grid.cw, sy: grid.ch };
}
