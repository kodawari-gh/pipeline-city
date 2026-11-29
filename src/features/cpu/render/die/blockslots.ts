// The rectangles inside a symbol where live text goes (the same geometry `glyph` draws). `blockart.ts` re-exports `slotsOf`.

import type { Block, BlockKind, Rect } from '../core/cpuplan';
import * as blockkit from './blockkit';
import { fetchWidth, isVertical, laneCount } from './glyphgeom';

/** The places of a symbol; each kind has some of them. */
export interface Slots {
  digits?: Rect[];
  words?: Rect[];
  word?: Rect;
  fields?: Rect[];
  lines?: Rect[];
  op?: Rect;
  operands?: Rect;
  out?: Rect;
}
type SlotBlock = Pick<Block, 'id' | 'kind' | 'label' | 'sub' | 'rect'>;
type SlotsFor = (a: Rect, b: SlotBlock) => Slots;

const WORD_BITS = blockkit.WORD_FIELDS.reduce((n, f) => n + f.bits, 0);

function dispatch({ x, y, w, h }: Rect, b: SlotBlock): Slots {
  const n = laneCount(b),
    gap = 4,
    sw = (w - (n - 1) * gap) / n,
    sh = Math.min(16, h);
  return {
    words: Array.from({ length: n }, (_, k) => ({ x: x + k * (sw + gap), y: y + (h - sh) / 2, w: sw, h: sh })),
  };
}

function pc({ x, y, w, h }: Rect): Slots {
  const gap = 3,
    dw = (w - 7 * gap) / 8,
    dh = Math.min(h, 22);
  return {
    digits: Array.from({ length: 8 }, (_, k) => ({
      x: x + k * (dw + gap) - 3,
      y: y + (h - dh) / 2,
      w: dw + 6,
      h: dh,
    })),
  }; // a little wider than the box: one digit fits either way
}

function fetch({ x, y, w, h }: Rect, b: SlotBlock): Slots {
  const n = fetchWidth(b),
    gap = 3,
    wh = Math.min(16, (h - (n - 1) * gap) / n);
  return { words: Array.from({ length: n }, (_, k) => ({ x, y: y + k * (wh + gap), w, h: wh })) };
}

/** The word standing up in a narrow column: the fields one under the other, the control lines as rows under it. */
function decodeTall({ x, y, w, h }: Rect): Slots {
  const wordH = h * 0.55,
    n = blockkit.CONTROL_LINES.length,
    lh = Math.min(11, (h - wordH - 6 - (n - 1) * 3) / n);
  let fy = y;
  const fields = blockkit.WORD_FIELDS.map((f) => {
    const fh = (wordH * f.bits) / WORD_BITS,
      r = { x, y: fy, w, h: fh };
    fy += fh;
    return r;
  });
  return {
    word: { x, y, w, h: wordH },
    fields,
    lines: Array.from({ length: n }, (_, k) => ({ x, y: y + wordH + 6 + k * (lh + 3), w, h: lh })),
  };
}

/** The word lying flat, the control lines in a row under it. */
function decodeFlat({ x, y, w, h }: Rect): Slots {
  const wh = Math.min(14, h * 0.4),
    ly = y + wh + 4,
    lh = Math.max(4, Math.min(11, h - wh - 6)),
    n = blockkit.CONTROL_LINES.length,
    lw = (w - (n - 1) * 3) / n;
  let fx = x;
  const fields = blockkit.WORD_FIELDS.map((f) => {
    const fw = (w * f.bits) / WORD_BITS,
      r = { x: fx, y, w: fw, h: wh };
    fx += fw;
    return r;
  });
  return {
    word: { x, y, w, h: wh },
    fields,
    lines: Array.from({ length: n }, (_, k) => ({ x: x + k * (lw + 3), y: ly, w: lw, h: lh })),
  };
}

function alu({ x, y, w, h }: Rect): Slots {
  const ah = Math.min(h, 56),
    ay = y + (h - ah) / 2,
    aw = Math.min(w * 0.5, 88),
    ax = x + w * 0.2,
    ow = Math.min(40, x + w - (ax + aw + 8));
  return {
    op: { x: ax + aw * 0.1, y: ay + ah * 0.3, w: aw * 0.8, h: ah * 0.4 },
    out: { x: ax + aw + 8, y: ay + ah * 0.3, w: ow, h: ah * 0.4 },
    operands: { x: ax, y: ay + ah + 1, w: aw + ow + 8, h: Math.max(0, y + h - (ay + ah) - 1) },
  };
}

function imm({ x, y, w, h }: Rect): Slots {
  const bh = Math.min(h, 18);
  return { out: { x: x + w * 0.44, y: y + (h - bh) / 2, w: w * 0.56, h: bh } };
}

function wb({ x, y, w, h }: Rect): Slots {
  const mw = Math.min(w * 0.3, 40),
    ox = x + w * 0.4 + mw + 8;
  return { out: { x: ox, y: y + h / 2 - 7, w: Math.max(0, x + w - ox), h: 14 } };
}

const SLOTS: Partial<Record<BlockKind, SlotsFor>> = {
  pc,
  fetch,
  decode: (a, b) => (isVertical(b) ? decodeTall(a) : decodeFlat(a)),
  alu,
  imm,
  wb,
  mul: ({ x, y, w, h }) => ({ out: { x: x + w * 0.62, y: y + h / 2 - 8, w: Math.min(60, w * 0.3), h: 16 } }),
  lsu: ({ x, y, w, h }) => ({ operands: { x: x + w * 0.45, y: y + h - 9, w: w * 0.55, h: 9 } }),
};

/** The rectangles inside the symbol of block `b` where live text goes. */
export function slotsOf(b: SlotBlock, a: Rect): Slots {
  const slots = b.id === 'disp' ? dispatch : SLOTS[b.kind];
  return slots?.(a, b) ?? {};
}
