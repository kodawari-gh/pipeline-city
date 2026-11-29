/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */

// The symbol of each block kind: the front end's here, the working units' in `blockunits.ts`. `blockart.ts` re-exports `glyph`.

import type { Graphics } from 'pixi.js';
import type { BlockKind } from '../core/cpuplan';
import * as blockkit from './blockkit';
import { slotsOf } from './blockslots';
import { UNIT_SYMBOLS } from './blockunits';
import { fetchWidth, isVertical, laneCount, latchSlots } from './glyphgeom';

type Draw = blockkit.SymbolDraw;

/** The lanes that leave for the scheduler this cycle. */
function dispatchLanes({ b, a: { x, y, w, h }, kit: { soft, rect, stub } }: Draw): void {
  const n = laneCount(b),
    gap = 4,
    sw = (w - (n - 1) * gap) / n,
    sh = Math.min(16, h);
  for (let k = 0; k < n; k++) {
    rect(x + k * (sw + gap), y + (h - sh) / 2, sw, sh, soft);
    stub(x + k * (sw + gap) + sw, y + h / 2, x + k * (sw + gap) + sw + gap, y + h / 2);
  }
}

const pc = ({ g, a, kit }: Draw): void => {
  blockkit.pcDigits(g, kit, a);
};

function nextpc({ a: { x, y, w, h }, kit: { mux } }: Draw): void {
  const mh = Math.min(h, 40),
    mw = Math.min(w * 0.35, 46);
  mux({ x: x + w * 0.38, y: y + (h - mh) / 2, w: mw, h: mh }, ['+4', 'br', 'irq']);
}

function pcadd({ a: { x, y, w, h }, kit: { adder } }: Draw): void {
  const r = Math.min(h / 2, w / 5, 17);
  adder({ cx: x + w / 2, cy: y + h / 2, r }, ['pc', '4']);
}

/** The words read this cycle, each as its fields. */
function fetch({ b, a: { x, y, w, h }, kit: { word } }: Draw): void {
  const n = fetchWidth(b),
    gap = 3,
    wh = Math.min(16, (h - (n - 1) * gap) / n);
  for (let k = 0; k < n; k++) {
    word({ x, y: y + k * (wh + gap), w, h: wh }, wh >= 9);
  }
}

/** The immediate: the sign bit copied up, then the field. */
function imm({ g, a: { x, y, w, h }, kit: { solid, soft, line, rect }, put }: Draw): void {
  const bh = Math.min(h, 18),
    by = y + (h - bh) / 2;
  rect(x, by, w * 0.4, bh, soft);
  rect(x + w * 0.44, by, w * 0.56, bh, solid);
  put('sign', x + w * 0.2, by + bh / 2, 7);
  put('imm', x + w * 0.72, by + bh / 2, 7);
  g.moveTo(x + w * 0.42, by + bh / 2)
    .lineTo(x + w * 0.44, by + bh / 2)
    .stroke({ width: 1.3, color: line });
}

/** In a narrow column the word stands up, its fields one under the other, and the lines it raises are rows under it. */
function decodeTall({ b, a, kit: { solid, soft, rect }, put }: Draw): void {
  const slots = slotsOf(b, a);
  for (const [k, r] of (slots.fields ?? []).entries()) {
    rect(r.x, r.y + 0.6, r.w, r.h - 1.2, k % 2 === 1 ? solid : soft);
    if (r.h >= 9) {
      put(blockkit.WORD_FIELDS[k]?.name ?? '', r.x + r.w / 2, r.y + r.h / 2, Math.min(7, r.h * 0.7));
    }
  }
  for (const [k, r] of (slots.lines ?? []).entries()) {
    rect(r.x, r.y, r.w, r.h, soft);
    if (r.h >= 7) {
      put(blockkit.CONTROL_LINES[k] ?? '', r.x + r.w / 2, r.y + r.h / 2, 6);
    }
  }
}

/** The word it holds, and the lines it raises. */
function decodeFlat({ a: { x, y, w, h }, kit: { soft, rect, word }, put }: Draw): void {
  const wh = Math.min(14, h * 0.4);
  word({ x, y, w, h: wh });
  const ly = y + wh + 4,
    lh = Math.max(4, Math.min(11, h - wh - 6)),
    n = blockkit.CONTROL_LINES.length,
    lw = (w - (n - 1) * 3) / n;
  for (const [k, t] of blockkit.CONTROL_LINES.entries()) {
    rect(x + k * (lw + 3), ly, lw, lh, soft);
    if (lh >= 7 && lw > 14) {
      put(t, x + k * (lw + 3) + lw / 2, ly + lh / 2, 6);
    }
  }
}

const decode = (d: Draw): void => {
  (isVertical(d.b) ? decodeTall : decodeFlat)(d);
};

/** A register for every signal that crosses the stage boundary, clocked together. */
function latch({ g, a, kit: { soft, line, rect } }: Draw): void {
  for (const r of latchSlots(a)) {
    rect(r.x, r.y, r.w, r.h, soft);
    g.poly([r.x + 1, r.y + r.h - 1, r.x + 4, r.y + r.h - 4, r.x + 7, r.y + r.h - 1]).stroke({
      width: 0.8,
      color: line,
    });
  }
}

function wb({ a: { x, y, w, h }, kit: { mux } }: Draw): void {
  const mh = Math.min(h, 40);
  mux({ x: x + w * 0.4, y: y + (h - mh) / 2, w: Math.min(w * 0.3, 40), h: mh }, ['alu', 'mem', 'pc+4']);
}

const SYMBOLS: Partial<Record<BlockKind, (d: Draw) => void>> = {
  pc,
  nextpc,
  pcadd,
  fetch,
  imm,
  decode,
  latch,
  wb,
  ...UNIT_SYMBOLS,
};

/** Draw the symbol of block `b` into `g`; `put` adds a label. */
export function glyph(g: Graphics, b: blockkit.SymbolBlock, { T, area, color, put }: blockkit.GlyphPen): void {
  const draw = b.id === 'disp' ? dispatchLanes : SYMBOLS[b.kind];
  draw?.({ g, b, a: area, kit: blockkit.glyphKit(g, { T, color, put }), put });
}
