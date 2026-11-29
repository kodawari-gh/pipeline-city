// What is inside a block of the secure module's die (docs/ACCEL.md "TPM", docs/DIE.md "Inside the blocks"): the schematic an engineer would draw for
// the part, drawn with the CPU die's own tools (`glyphKit`) so the two read as one family. The link to the chipset is a ladder of signal lanes, the
// registers are the six words the CPU sees as rows of hex digits, the sequencer is its four states and a counter, the hash engine the round unit the
// checksum kernel's hash needs (h * 33 ^ w), the quote engine a shift register xor-ed with the nonce, the sealed storage a table of handle and value,
// the bus master an address and a data latch on the RAM bus, the range guard a ruler over RAM with the protected window on it and the comparators
// that decide whether an access may pass. Pure drawing into a Graphics (and a callback for the few labels); the rectangles the live layer lights are
// the `*Geom` functions (`tpmgeom.ts`, `tpmgeomengines.ts`), shared by the drawing and by `tpmLive` (`tpmlive.ts`). Here: the entry point and the
// link, the registers and the sequencer; the engines are in `tpmglyphengines.ts`.
import type { Graphics } from 'pixi.js';
import { must } from '../../board/render/layout/geoBase';
import { lpcGeom, regsGeom, seqGeom, STATE_NAMES, tpmGlyphArea } from './tpmgeom';
import { drawGuard, drawHash, drawQuote, drawRam, drawVault } from './tpmglyphengines';
import * as tpmpen from './tpmpen';
import type { TpmBlock } from './tpmplan';

const FLAG_LABELS = ['BSY', 'ERR', 'PRS', 'DNE', 'PRT'] as const;

function drawLpc({ a, lab, panel, lane }: tpmpen.TpmPen): void {
  const q = lpcGeom(a);
  for (const p of q.pins) {
    lab(p.name, { x: a.x, y: p.cy });
    lane(p.lane, p.cells);
  }
  panel(q.meter);
  lab('20 ticks each way', q.note);
}

function drawRegs({ a, lab, mid, outline, tile, panel }: tpmpen.TpmPen): void {
  for (const [k, row] of regsGeom(a).rows.entries()) {
    lab(row.name, { x: a.x, y: row.y + row.h / 2 });
    if (k === 0) {
      for (const [j, r] of row.chips.entries()) {
        panel(r);
        mid(r, must(FLAG_LABELS[j], 'TPM status flag'), Math.min(7, row.h * 0.5));
      }
    } else {
      for (const d of row.digits) {
        tile(d);
      }
      outline(row.value);
    }
  }
}

function drawSeq({ g, a, kit, mid, panel, arrow }: tpmpen.TpmPen): void {
  const q = seqGeom(a);
  for (const [k, r] of q.states.entries()) {
    panel(r);
    mid(r, must(STATE_NAMES[k], 'TPM state name'), Math.min(8, r.h * 0.4));
    if (k < 3) {
      arrow(r.x + r.w + 2, r.y + r.h / 2, r.x + r.w + q.gapw - 2);
    }
  }
  // the way back from OUT to IDLE
  const s0 = must(q.states[0], 'TPM state'),
    s3 = must(q.states[3], 'TPM state'),
    by = s0.y + s0.h + 3;
  g.moveTo(s3.x + s3.w / 2, s3.y + s3.h)
    .lineTo(s3.x + s3.w / 2, by)
    .lineTo(s0.x + s0.w / 2, by)
    .lineTo(s0.x + s0.w / 2, s0.y + s0.h)
    .stroke({ width: 1, color: kit.line, alpha: 0.55 });
  panel(q.bar);
}

const DRAW: Record<TpmBlock['kind'], (pen: tpmpen.TpmPen) => void> = {
  lpc: drawLpc,
  regs: drawRegs,
  seq: drawSeq,
  hash: drawHash,
  quote: drawQuote,
  vault: drawVault,
  ramport: drawRam,
  guard: drawGuard,
};

/** Draw the symbol of block `b` into `g`; a block too small for a symbol is left alone. */
export function tpmGlyph(g: Graphics, b: Pick<TpmBlock, 'kind' | 'rect'>, style: tpmpen.TpmStyle): void {
  const a = tpmGlyphArea(b);
  if (a) {
    DRAW[b.kind](tpmpen.tpmPen(g, a, style));
  }
}
