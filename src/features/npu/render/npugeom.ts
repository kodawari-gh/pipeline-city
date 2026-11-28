import type { Rect } from '../../cpu/render/core/cpuplan';
import { must } from '../../cpu/sim/must';
import type { NpuBlock } from './npuplan';
import { NPU_TILES } from '@/core/sim/memmap';
import { NPU_CELL_WORDS, NPU_LIST_SHOWN } from '../sim/port';

// The geometry of the symbols inside the AI card's die (npuglyph.ts): the rectangles the drawing, the live layer and the hover table share.

const NPU_GLYPH_KINDS = new Set<NpuBlock['kind']>(['host', 'ctl', 'desc', 'tiles', 'array', 'post', 'cardmem']);

/** The area a symbol may use: the block under its name (the area the CPU die's cell grids fill), or null when the block is too small. */
export function npuGlyphArea(b: Pick<NpuBlock, 'kind' | 'rect'>): Rect | null {
  if (!NPU_GLYPH_KINDS.has(b.kind)) {
    return null;
  }
  const r = b.rect,
    head = r.h >= 70 ? 44 : r.h * 0.55;
  const a = { x: r.x + 8, y: r.y + head, w: r.w - 16, h: r.y + r.h - 6 - (r.y + head) };
  return a.w > 8 && a.h > 6 ? a : null;
}

// oxlint-disable-next-line eslint/max-params -- a rectangle is its four numbers
const R = (x: number, y: number, w: number, h: number): Rect => ({ x, y, w, h });

const HOST_PINS = ['clk', 'tx0', 'tx1', 'rx0', 'rx1'] as const;
const CTL_NAMES = ['status', 'desc', 'count', 'cycles', 'fault', 'grid'] as const;

export interface HostGeom {
  pins: { name: (typeof HOST_PINS)[number]; cy: number; lane: Rect; cells: Rect[] }[];
  meter: Rect;
  note: Rect;
}

/** The PCIe link: a lane per signal, each a row of cells the bits march along, and a meter for the ticks a hop takes. */
export function hostGeom(a: Rect): HostGeom {
  const n = HOST_PINS.length,
    lw = 30,
    foot = 34,
    pitch = Math.min(34, (a.h - foot) / n);
  const pins = HOST_PINS.map((name, k) => {
    const cy = a.y + (k + 0.5) * pitch,
      lane = R(a.x + lw, cy - 4, a.w - lw, 8),
      cw = lane.w / 10;
    return {
      name,
      cy,
      lane,
      cells: Array.from({ length: 10 }, (_, j) => R(lane.x + j * cw + 1, lane.y + 1, cw - 2, lane.h - 2)),
    };
  });
  const meter = R(a.x, a.y + n * pitch + 6, a.w, 8);
  return { pins, meter, note: R(a.x, meter.y + 10, a.w, 14) };
}

export interface CtlRow {
  name: (typeof CTL_NAMES)[number];
  y: number;
  h: number;
  value: Rect;
  chips: Rect[];
}

/** The registers the CPU writes: the status as chips, then a name and a value each. */
export function ctlGeom(a: Rect): CtlRow[] {
  const n = CTL_NAMES.length,
    pitch = a.h / n,
    nw = 44,
    h = Math.max(8, pitch - 8),
    vx = a.x + nw,
    vw = a.w - nw,
    cw = (vw - 3 * 3) / 4;
  return CTL_NAMES.map((name, k) => {
    const y = a.y + k * pitch + 4;
    return {
      name,
      y,
      h,
      value: R(vx, y, vw, h),
      chips: Array.from({ length: 4 }, (_, j) => R(vx + j * (cw + 3), y, cw, h)),
    };
  });
}

export interface DescGeom {
  pitch: number;
  rows: { row: Rect; idx: Rect; op: Rect; a: Rect; b: Rect }[];
  foot: Rect;
}

/** The descriptor queue: the first NPU_LIST_SHOWN rows of the list (index, operation, two operands), and a line under them for the rest. */
export function descGeom(a: Rect): DescGeom {
  const pitch = Math.min(26, (a.h - 18) / NPU_LIST_SHOWN),
    h = Math.max(8, pitch - 4),
    iw = 18,
    ow = 66,
    aw = (a.w - iw - ow - 6) / 2;
  return {
    pitch,
    rows: Array.from({ length: NPU_LIST_SHOWN }, (_, k) => {
      const y = a.y + k * pitch + 2;
      return {
        row: R(a.x, y, a.w, h),
        idx: R(a.x, y, iw, h),
        op: R(a.x + iw + 2, y, ow, h),
        a: R(a.x + iw + ow + 4, y, aw, h),
        b: R(a.x + iw + ow + 6 + aw, y, aw, h),
      };
    }),
    foot: R(a.x, a.y + NPU_LIST_SHOWN * pitch + 4, a.w, 14),
  };
}

export interface TileGeom {
  box: Rect;
  name: Rect;
  cells: Rect[];
}

/** The tile registers: four boxes, each with a small K x K grid of cells (lit when the tile has been loaded). */
export function tilesGeom(a: Rect, K: number): TileGeom[] {
  const gap = 10,
    tw = (a.w - (NPU_TILES - 1) * gap) / NPU_TILES,
    nw = 18;
  return Array.from({ length: NPU_TILES }, (_, t) => {
    const box = R(a.x + t * (tw + gap), a.y, tw, a.h),
      area = R(box.x + nw + 2, box.y + 2, box.w - nw - 4, box.h - 4);
    const p = Math.min(area.w / K, area.h / K),
      ox = area.x + (area.w - p * K) / 2,
      oy = area.y + (area.h - p * K) / 2;
    return {
      box,
      name: R(box.x + 2, box.y, nw, box.h),
      cells: Array.from({ length: K * K }, (_cell, k) =>
        R(ox + (k % K) * p + 0.8, oy + Math.floor(k / K) * p + 0.8, p - 1.6, p - 1.6),
      ),
    };
  });
}

export interface ArrayGeom {
  p: number;
  cells: Rect[];
  /** The stubs from a cell to the next one east and the next one south. */
  east: Rect[];
  south: Rect[];
  rowIn: Rect[];
  colIn: Rect[];
  cap: Rect;
}

/** The array: K x K cells with a gap the data runs in, the activation inputs on the west edge (one a row), the weight inputs on the north edge (one a column). */
export function arrayGeom(a: Rect, K: number): ArrayGeom {
  const gx = 24,
    gy = 12,
    foot = 16,
    g = R(a.x + gx, a.y + gy, a.w - gx - 6, a.h - gy - foot);
  // a cell is wider than tall when the block is (the sum shows in it), but not by more than two and a bit
  const ph = g.h / K,
    pw = Math.min(g.w / K, ph * 2.2),
    ox = g.x + (g.w - pw * K) / 2,
    oy = g.y,
    iw = Math.max(4, pw - 8),
    ih = Math.max(4, ph - 8);
  const cells = Array.from({ length: K * K }, (_, k) =>
    R(ox + (k % K) * pw + (pw - iw) / 2, oy + Math.floor(k / K) * ph + (ph - ih) / 2, iw, ih),
  );
  return {
    p: ph,
    cells,
    east: cells.map((c) => R(c.x + c.w, c.y + c.h / 2 - 1.5, pw - iw, 3)),
    south: cells.map((c) => R(c.x + c.w / 2 - 1.5, c.y + c.h, 3, ph - ih)),
    rowIn: Array.from({ length: K }, (_, i) => {
      const c = must(cells[i * K], 'array cell');
      return R(a.x + 2, c.y + c.h / 2 - 1.5, ox + (pw - iw) / 2 - a.x - 2, 3);
    }),
    colIn: cells.slice(0, K).map((c) => R(c.x + c.w / 2 - 1.5, a.y + 2, 3, oy + (ph - ih) / 2 - a.y - 2)),
    cap: R(a.x, a.y + a.h - foot + 2, a.w, 14),
  };
}

interface PostRow {
  box: Rect;
  cells: Rect[];
}

export interface PostGeom {
  h: number;
  cy: number;
  inRow: PostRow;
  add: { cx: number; cy: number; r: number };
  relu: Rect;
  outRow: PostRow;
}

/** The bias and relu stage: a row of K accumulator values in, the adder with the bias, the max(0, x) unit, a row of K values out. */
export function postGeom(a: Rect, K: number): PostGeom {
  const h = Math.min(22, a.h - 4),
    cy = a.y + a.h / 2,
    row = (x: number, w: number): PostRow => ({
      box: R(x, cy - h / 2, w, h),
      cells: Array.from({ length: K }, (_, k) =>
        R(x + 2 + k * ((w - 4) / K), cy - h / 2 + 2, (w - 4) / K - 1.5, h - 4),
      ),
    });
  return {
    h,
    cy,
    inRow: row(a.x, a.w * 0.28),
    add: { cx: a.x + a.w * 0.38, cy, r: Math.min(9, h / 2) },
    relu: R(a.x + a.w * 0.46, cy - h / 2, a.w * 0.16, h),
    outRow: row(a.x + a.w * 0.72, a.w * 0.28),
  };
}

export interface MemGeom {
  cols: number;
  rows: number;
  cells: Rect[];
  map: Rect;
  rd: Rect;
  wr: Rect;
  key: Rect;
}

/**
 * Card memory as a map, like the RAM sticks' (docs/DIE.md "Memory"): one square cell per `NPU_CELL_WORDS` words (a 4 x 4 tile), coloured by what lives there
 * and as strong as it is full, with the readout of what a step reads and writes and the key of the colours under it.
 */
export function memGeom(a: Rect, memBytes: number): MemGeom {
  const n = Math.max(1, Math.ceil(memBytes / 4 / NPU_CELL_WORDS)),
    foot = 44,
    y0 = a.y + 12,
    h = Math.max(24, a.h - 12 - foot);
  const square = Math.round(Math.sqrt((n * a.w) / h));
  const cols = Math.max(1, Math.min(n, square)),
    rows = Math.ceil(n / cols),
    cw = a.w / cols,
    ch = Math.min(h / rows, cw * 1.25);
  const cells = Array.from({ length: n }, (_, i) =>
    R(a.x + (i % cols) * cw + 0.6, y0 + Math.floor(i / cols) * ch + 0.6, cw - 1.2, ch - 1.2),
  );
  const map = R(a.x, y0, a.w, rows * ch),
    ty = map.y + map.h + 4;
  return {
    cols,
    rows,
    cells,
    map,
    rd: R(a.x, ty, a.w / 2 - 4, 14),
    wr: R(a.x + a.w / 2 + 4, ty, a.w / 2 - 4, 14),
    key: R(a.x, ty + 18, a.w, 12),
  };
}

/** The cells `[first, last]` a byte range of card memory covers (clamped to the map). */
export function cellsOfRange(lo: number, hi: number, memBytes: number): [number, number] {
  const n = Math.max(1, Math.ceil(memBytes / 4 / NPU_CELL_WORDS)),
    bytes = NPU_CELL_WORDS * 4;
  return [
    Math.max(0, Math.min(n - 1, Math.floor(lo / bytes))),
    Math.max(0, Math.min(n - 1, Math.ceil(hi / bytes) - 1)),
  ];
}
