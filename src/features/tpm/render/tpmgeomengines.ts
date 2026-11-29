// Where the parts of the secure module's engine symbols sit (the hash and quote engines, the sealed storage, the bus master and the range guard),
// shared by the drawing and the live layer; see `tpmgeom.ts`.
import type { Rect } from '../../cpu/render/core/cpuplan';
import { R } from '../../board/render/layout/geoBase';

export interface HashGeom {
  rowH: number;
  word: Rect;
  steps: Rect[];
  acc: Rect;
  x0: number;
  x1: number;
  loopY: number;
  accDigits: Rect[];
  seed: Rect;
  bar: Rect;
  out: Rect;
}

/** The hash engine: the word in, the round unit (`stages` steps on the serial module, one on the fast one), the accumulator with its feedback, the seed, the progress and the result. */
export function hashGeom(a: Rect, stages: number): HashGeom {
  const rowH = Math.min(38, a.h * 0.36),
    arrow = 16,
    word = R(a.x, a.y, 104, rowH),
    acc = R(a.x + a.w - 176, a.y, 176, rowH);
  const x0 = word.x + word.w + arrow,
    x1 = acc.x - arrow,
    steps: Rect[] = [];
  if (stages > 1) {
    const gp = 8,
      sw = (x1 - x0 - (stages - 1) * gp) / stages;
    for (let k = 0; k < stages; k++) {
      steps.push(R(x0 + k * (sw + gp), a.y, sw, rowH));
    }
  } else {
    steps.push(R(x0, a.y, x1 - x0, rowH));
  }
  const dw = (acc.w - 14) / 8,
    y2 = a.y + rowH + 26;
  return {
    rowH,
    word,
    steps,
    acc,
    x0,
    x1,
    loopY: a.y + rowH + 10,
    accDigits: Array.from({ length: 8 }, (_, j) => R(acc.x + 2 + j * (dw + 1.5), acc.y + rowH * 0.2, dw, rowH * 0.6)),
    seed: R(a.x, y2, 104, 18),
    bar: R(a.x + 104 + arrow, y2, acc.x - arrow - (a.x + 104 + arrow), 18),
    out: R(acc.x, y2, acc.w, 18),
  };
}

export interface QuoteGeom {
  nonce: Rect;
  xor: { cx: number; cy: number; r: number };
  prng: Rect;
  quote: Rect;
  wireY: number;
  cells: Rect[];
  rounds: Rect[];
}

/** The quote engine: the nonce and the shift register meet in an xor, then the signing rounds, then the quote. */
export function quoteGeom(a: Rect, rounds: number): QuoteGeom {
  const h = Math.min(20, a.h - 6),
    nonce = R(a.x, a.y, 60, h),
    xor = { cx: nonce.x + nonce.w + 22, cy: a.y + h / 2, r: Math.min(8, h / 2) };
  const prng = R(xor.cx + 22, a.y, 150, h),
    quote = R(a.x + a.w - 110, a.y, 110, h),
    rx0 = prng.x + prng.w + 22,
    rx1 = quote.x - 16,
    gp = 6;
  const rw = Math.min(46, (rx1 - rx0 - (rounds - 1) * gp) / rounds);
  return {
    nonce,
    xor,
    prng,
    quote,
    wireY: a.y + h + 6,
    cells: Array.from({ length: 16 }, (_, j) =>
      R(prng.x + 2 + j * ((prng.w - 4) / 16), a.y + 2, (prng.w - 4) / 16 - 1.5, h - 4),
    ),
    rounds: Array.from({ length: rounds }, (_, k) => R(rx0 + k * (rw + gp), a.y, rw, h)),
  };
}

export interface VaultSlot {
  slot: Rect;
  handle: Rect;
  value: Rect;
}

/** The sealed storage: a table of slots, a handle and a value in each. */
export function vaultGeom(a: Rect, keys: number): VaultSlot[] {
  const gx = 16,
    gy = 4,
    rows = Math.ceil(keys / 2),
    sw = (a.w - gx) / 2,
    sh = (a.h - (rows - 1) * gy) / rows;
  return Array.from({ length: keys }, (_, k) => {
    const x = a.x + (k % 2) * (sw + gx),
      y = a.y + Math.floor(k / 2) * (sh + gy);
    return {
      slot: R(x, y, sw, sh),
      handle: R(x + 26, y + 2, 64, sh - 4),
      value: R(x + 94, y + 2, sw - 94 - 4, sh - 4),
    };
  });
}

/** One bus to the RAM: its lane and the cells along it. */
export interface RamBus {
  cy: number;
  lane: Rect;
  cells: Rect[];
}

export interface RamGeom {
  addr: Rect;
  data: Rect;
  req: Rect;
  ack: Rect;
  count: Rect;
  busA: RamBus;
  busD: RamBus;
  bx: number;
  bw: number;
}

/** The bus master: the address it drives, the word it latches, the request and the acknowledge, and the lanes of the RAM bus. */
export function ramGeom(a: Rect): RamGeom {
  const addr = R(a.x, a.y, 240, 26),
    data = R(a.x, a.y + 38, 240, 26),
    bx = a.x + 240 + 18,
    bw = a.x + a.w - bx - 4,
    cw = bw / 10;
  const lane = (cy: number) => ({
    cy,
    lane: R(bx, cy - 5, bw, 10),
    cells: Array.from({ length: 10 }, (_, j) => R(bx + j * cw + 1, cy - 4, cw - 2, 8)),
  });
  return {
    addr,
    data,
    req: R(a.x, a.y + 78, 56, 16),
    ack: R(a.x + 66, a.y + 78, 56, 16),
    count: R(a.x + 140, a.y + 78, 240, 16),
    busA: lane(addr.y + 13),
    busD: lane(data.y + 13),
    bx,
    bw,
  };
}

export interface GuardGeom {
  ruler: Rect;
  lo: Rect;
  hi: Rect;
  cmpLo: { x: number; cy: number };
  cmpHi: { x: number; cy: number };
  gate: { x: number; cy: number };
  allow: Rect;
  trap: Rect;
  sur: Rect;
  cnt: Rect;
  lock: { cx: number; cy: number; s: number };
}

/** The range guard: the ruler over RAM with the window on it, the bounds, the two comparators and the gate that lets an access pass, the surcharge and the lock. */
export function guardGeom(a: Rect): GuardGeom {
  const ruler = R(a.x, a.y + 16, a.w, 18),
    lo = R(a.x + 22, a.y + 58, 150, 22),
    hi = R(a.x + 22, a.y + 90, 150, 22);
  return {
    ruler,
    lo,
    hi,
    cmpLo: { x: a.x + 190, cy: lo.y + 11 },
    cmpHi: { x: a.x + 190, cy: hi.y + 11 },
    gate: { x: a.x + 238, cy: lo.y + 28 },
    allow: R(a.x + 282, lo.y, 66, 20),
    trap: R(a.x + 282, hi.y + 2, 66, 20),
    sur: R(a.x, a.y + 130, 200, 18),
    cnt: R(a.x + 210, a.y + 130, a.w - 210, 18),
    lock: { cx: a.x + a.w - 52, cy: a.y + 98, s: 44 },
  };
}

/** The window the protected range cuts out of the ruler (RAM is `ram` bytes). */
export function guardWindow(ruler: Rect, range: { lo: number; hi: number }, ram: number): Rect {
  const x0 = ruler.x + (Math.min(ram, range.lo) / ram) * ruler.w,
    x1 = ruler.x + (Math.min(ram, range.hi) / ram) * ruler.w;
  return R(x0, ruler.y, Math.max(2, x1 - x0), ruler.h);
}
