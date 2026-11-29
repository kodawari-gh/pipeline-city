// Where the memory parts of a graphics card put things (gpumem.ts, gpumemlive.ts): the map of card memory and its row buffer, a bank's array, and the words a value
// reads as. Pure geometry and data, no Pixi.

import { GPU_FRAME } from '@/core/sim/memmap';
import { KERNEL_LAYOUT } from '../sim/kernels';
import type { LiveGlyph } from '../../cpu/render/die/blockart';
import type { Rect } from '../../cpu/render/core/cpuplan';

/** Words of card memory one entry of `GpuView.fill` covers (machine/gpu.ts `GPU_FILL_WORDS`). */
const FILL_WORDS = 4;
const SLOTS = 9;

export type Colored = LiveGlyph['lit'][number]['color'];

/** A word read as a signed 32-bit number. */
export const signed = (v: number): number => Int32Array.of(v)[0] ?? 0;
/** A value as a cell can hold it: a small number as it is, a big one in hex. */
export const compact = (v: number): string =>
  Math.abs(signed(v)) < 100_000 ? String(signed(v)) : `0x${(v >>> 0).toString(16)}`;
export const h4 = (n: number): string => (n >>> 0).toString(16).padStart(4, '0');

/** The card memory's drawing. */
export interface DramGeom {
  cw: number;
  cols: number;
  rows: number;
  foot: number;
  by: number;
  bw: number;
  slots: Rect[];
  total: number;
}

/** The card memory's drawing: the map of cells (a square of `cw` per cell), the row buffer's slots under it and the controller. */
export function dramGeom(a: Rect): DramGeom {
  const { x, y, w, h } = a,
    foot = h > 150 ? 46 : 0,
    cw = 9,
    cols = Math.min(64, Math.floor(w / cw)),
    rows = Math.min(40, Math.floor((h - foot) / cw));
  const by = y + rows * cw + 4,
    bw = cols * cw;
  const slots: Rect[] =
    foot > 0
      ? Array.from({ length: SLOTS }, (_, k) => ({ x: x + (k * bw) / SLOTS + 1, y: by, w: bw / SLOTS - 2, h: 22 }))
      : [];
  return { cw, cols, rows, foot, by, bw, slots, total: cols * rows };
}

/** Cell `k` of the memory map. */
export function dramMapCell(a: Rect, g: DramGeom, k: number): Rect {
  return { x: a.x + (k % g.cols) * g.cw + 1, y: a.y + Math.floor(k / g.cols) * g.cw + 1, w: g.cw - 2, h: g.cw - 2 };
}

/** Which kind of memory an address is: the kernel's code, its launch words, the picture it draws, or the rest. */
export function gpuRegion(addr: number): 'code' | 'args' | 'frame' | 'work' {
  if (addr < KERNEL_LAYOUT.param) {
    return 'code';
  }
  if (addr < GPU_FRAME.at) {
    return 'args';
  }
  return addr < GPU_FRAME.at + GPU_FRAME.words * 4 ? 'frame' : 'work';
}
const REGION_COLOR: Record<ReturnType<typeof gpuRegion>, Colored> = {
  code: 'alu',
  args: 'br',
  frame: 'st',
  work: 'ld',
};

/** The non-zero words in the entries of `fill` from `from` to `to`. */
function wordsIn(fill: readonly number[], from: number, to: number): number {
  let n = 0;
  for (let i = from; i <= to; i++) {
    n += fill[i] ?? 0;
  }
  return n;
}

/** The cells of the map that hold something: each tinted by what lives there, as strong as it is full (`fill`: non-zero words per `FILL_WORDS`). */
export function dramFill(
  a: Rect,
  bytes: number,
  fill: readonly number[] | undefined,
): { rect: Rect; color: Colored; a: number }[] {
  const out: { rect: Rect; color: Colored; a: number }[] = [];
  if (fill === undefined || bytes === 0) {
    return out;
  }
  const g = dramGeom(a),
    per = bytes / g.total,
    blockBytes = FILL_WORDS * 4;
  for (let k = 0; k < g.total; k++) {
    const lo = k * per,
      i0 = Math.floor(lo / blockBytes),
      i1 = Math.max(i0, Math.floor((lo + per - 1) / blockBytes));
    const n = wordsIn(fill, i0, i1);
    if (n === 0) {
      continue;
    }
    const f = Math.min(1, n / ((i1 - i0 + 1) * FILL_WORDS));
    out.push({ rect: dramMapCell(a, g, k), color: REGION_COLOR[gpuRegion(lo)], a: 0.2 + 0.7 * f });
  }
  return out;
}

/** The cell of the memory map that holds byte address `addr` of a card memory of `bytes`. */
export function dramCellRect(a: Rect, bytes: number, addr: number): Rect {
  const g = dramGeom(a),
    k = Math.max(0, Math.min(g.total - 1, Math.floor((addr / bytes) * g.total)));
  return dramMapCell(a, g, k);
}

/** A bank's array: which way it runs, how many slots it has and where each one is. */
export interface BankGeom {
  horizontal: boolean;
  n: number;
  slot: (j: number) => Rect;
}

/** A bank's array: the rows (or, for a wide one, the columns) its words fall into. */
export function bankGeom(r: Rect): BankGeom {
  const horizontal = r.w >= r.h,
    head = horizontal ? 0 : Math.min(9, r.h * 0.08),
    foot = horizontal ? 0 : Math.min(8, r.h * 0.07);
  const by = r.y + head,
    bh = r.h - head - foot;
  if (horizontal) {
    const n = Math.max(1, Math.floor(r.w / 6));
    return {
      horizontal,
      n,
      slot: (j: number): Rect => ({ x: r.x + (j * r.w) / n, y: r.y + 1.5, w: r.w / n, h: r.h - 3 }),
    };
  }
  const n = Math.max(1, Math.floor(bh / 6)),
    dec = r.h >= 90 && r.w >= 60 ? 10 : 0;
  return {
    horizontal,
    n,
    slot: (j: number): Rect => ({ x: r.x + 1.5 + dec, y: by + (j * bh) / n, w: r.w - 3 - dec, h: bh / n }),
  };
}
