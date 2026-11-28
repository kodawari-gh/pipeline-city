// Where the parts of the secure module's symbols sit: the rectangles the drawing (`tpmglyph.ts`) and the live layer (`tpmlive.ts`) share. Here: the
// symbol's area, the link to the chipset, the registers and the sequencer; the engines are in `tpmgeomengines.ts`.
import type { Rect } from '../../cpu/render/core/cpuplan';
import { R } from '../../board/render/layout/geoBase';
import type { TpmBlock } from './tpmplan';

/** The plan input's measures the symbols depend on. */
export interface TpmOpt {
  stages: number;
  rounds: number;
  keys: number;
}

const TPM_GLYPH_KINDS = new Set<TpmBlock['kind']>(['lpc', 'regs', 'seq', 'hash', 'quote', 'vault', 'ramport', 'guard']);

/** The area a symbol may use: the block under its name (the area the CPU die's cell grids fill), or null when the block is too small. */
export function tpmGlyphArea(b: Pick<TpmBlock, 'kind' | 'rect'>): Rect | null {
  if (!TPM_GLYPH_KINDS.has(b.kind)) {
    return null;
  }
  const r = b.rect,
    head = r.h >= 70 ? 44 : r.h * 0.55;
  const a = { x: r.x + 8, y: r.y + head, w: r.w - 16, h: r.y + r.h - 6 - (r.y + head) };
  return a.w > 8 && a.h > 6 ? a : null;
}

const REG_NAMES = ['status', 'cmd', 'arg0', 'arg1', 'result', 'fault'] as const;
export const STATE_NAMES = ['IDLE', 'IN', 'WORK', 'OUT'] as const;
const LPC_PINS = ['clk', 'frame', 'ad0', 'ad1', 'ad2', 'ad3', 'rst'] as const;

/** One signal of the link: its lane and the cells along it. */
export interface LpcPin {
  name: string;
  cy: number;
  lane: Rect;
  cells: Rect[];
}

export interface LpcGeom {
  pins: LpcPin[];
  meter: Rect;
  note: { x: number; y: number };
  lw: number;
}

/** The header link: a lane per signal, each a row of cells the bits march along, and a meter for the ticks a hop takes. */
export function lpcGeom(a: Rect): LpcGeom {
  const n = LPC_PINS.length,
    lw = 32,
    foot = 44,
    pitch = Math.min(44, (a.h - foot) / n);
  const pins = LPC_PINS.map((name, k) => {
    const cy = a.y + (k + 0.5) * pitch,
      lane = R(a.x + lw, cy - 5, a.w - lw, 10),
      cw = lane.w / 10;
    return {
      name,
      cy,
      lane,
      cells: Array.from({ length: 10 }, (_, j) => R(lane.x + j * cw + 1, lane.y + 1, cw - 2, lane.h - 2)),
    };
  });
  const meter = R(a.x, a.y + n * pitch + 14, a.w, 10);
  return { pins, meter, note: { x: a.x, y: meter.y + 22 }, lw };
}

export interface RegsGeom {
  nw: number;
  rows: { name: string; y: number; h: number; value: Rect; digits: Rect[]; chips: Rect[] }[];
}

/** The six registers: a name and eight hex digits each, the status row as five flag chips. */
export function regsGeom(a: Rect): RegsGeom {
  const n = REG_NAMES.length,
    pitch = a.h / n,
    nw = 46,
    h = Math.max(8, pitch - 8),
    vx = a.x + nw,
    vw = a.w - nw,
    gap = 2,
    dw = (vw - 7 * gap) / 8,
    cw = (vw - 4 * 3) / 5;
  return {
    nw,
    rows: REG_NAMES.map((name, k) => {
      const y = a.y + k * pitch + 4;
      return {
        name,
        y,
        h,
        value: R(vx, y, vw, h),
        digits: Array.from({ length: 8 }, (_, j) => R(vx + j * (dw + gap), y, dw, h)),
        chips: Array.from({ length: 5 }, (_, j) => R(vx + j * (cw + 3), y, cw, h)),
      };
    }),
  };
}

export interface SeqGeom {
  states: Rect[];
  gapw: number;
  bar: Rect;
  cmd: Rect;
}

/** The sequencer: its four states, the bar of the phase's ticks and the line naming the command. */
export function seqGeom(a: Rect): SeqGeom {
  const sh = Math.min(26, a.h * 0.38),
    gapw = 16,
    sw = (a.w - 3 * gapw) / 4;
  const bar = R(a.x, a.y + sh + 8, a.w, 8);
  return {
    states: STATE_NAMES.map((_, k) => R(a.x + k * (sw + gapw), a.y, sw, sh)),
    gapw,
    bar,
    cmd: R(a.x, bar.y + 14, a.w, Math.max(10, a.y + a.h - (bar.y + 14))),
  };
}
