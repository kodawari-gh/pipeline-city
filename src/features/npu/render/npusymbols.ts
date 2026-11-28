import type { Graphics } from 'pixi.js';
import * as blockart from '../../cpu/render/die/blockart';
import { must } from '../../cpu/sim/must';
import type { Theme } from '@/core/render/theme';
import type { NpuBlock } from './npuplan';
import { GPU_HOP_TICKS } from '@/core/sim/memmap';
import { ctlGeom, descGeom, hostGeom, npuGlyphArea, tilesGeom } from './npugeom';
import { box, lab, outline, softCells } from './npupen';
import type * as npupenTypes from './npupen';
import { arraySymbol, cardMemSymbol, postSymbol } from './npusymbolswork';

// The symbols inside the AI card's die that do not move: the link, the registers, the descriptor queue and the tiles (the array and what follows it are in npusymbolswork.ts).

const FLAGS = ['BSY', 'ERR', 'DNE', 'PRS'] as const;

type NpuPen = npupenTypes.NpuPen;

function hostSymbol(p: NpuPen): void {
  const { a, kit } = p,
    q = hostGeom(a);
  for (const pin of q.pins) {
    lab(p, pin.name, { x: a.x, y: pin.cy, size: 7 });
    box(p, pin.lane, kit.soft);
    softCells(p, pin.cells);
    outline(p, pin.lane);
  }
  box(p, q.meter, kit.soft);
  outline(p, q.meter);
  lab(p, `${GPU_HOP_TICKS} ticks each way`, { x: q.note.x, y: q.note.y + 6, size: 7 });
}

function ctlSymbol(p: NpuPen): void {
  const { a, kit, put } = p;
  for (const [k, row] of ctlGeom(a).entries()) {
    lab(p, row.name, { x: a.x, y: row.y + row.h / 2, size: 7.5 });
    if (k === 0) {
      for (const [j, r] of row.chips.entries()) {
        box(p, r, kit.soft);
        outline(p, r);
        put(must(FLAGS[j], 'status flag'), r.x + r.w / 2, r.y + r.h / 2, Math.min(7, row.h * 0.5));
      }
    } else {
      box(p, row.value, kit.soft);
      outline(p, row.value);
    }
  }
}

function descSymbol(p: NpuPen): void {
  const q = descGeom(p.a);
  for (const [k, r] of q.rows.entries()) {
    for (const x of [r.idx, r.op, r.a, r.b]) {
      box(p, x, p.kit.soft);
      outline(p, x);
    }
    p.put(String(k), r.idx.x + r.idx.w / 2, r.idx.y + r.idx.h / 2, Math.min(7.5, r.idx.h * 0.6));
  }
  outline(p, q.foot);
}

function tilesSymbol(p: NpuPen): void {
  for (const [k, t] of tilesGeom(p.a, p.grid).entries()) {
    box(p, t.box, p.T.die);
    outline(p, t.box);
    p.put(`t${k}`, t.name.x + t.name.w / 2, t.name.y + t.name.h / 2, Math.min(8, t.box.h * 0.4));
    softCells(p, t.cells);
  }
}

const SYMBOLS: Readonly<Partial<Record<NpuBlock['kind'], (p: NpuPen) => void>>> = {
  host: hostSymbol,
  ctl: ctlSymbol,
  desc: descSymbol,
  tiles: tilesSymbol,
  array: arraySymbol,
  post: postSymbol,
  cardmem: cardMemSymbol,
};

/** Draw the symbol of block `b` into `g`; `put` adds a label. `grid` is the array size. */
export function npuGlyph(
  g: Graphics,
  b: NpuBlock,
  { T, color, put, grid, memBytes }: { T: Theme; color: string; put: blockart.Put; grid: number; memBytes: number },
): void {
  const a = npuGlyphArea(b);
  if (!a) {
    return;
  }
  const kit = blockart.glyphKit(g, { T, color, put });
  SYMBOLS[b.kind]?.({ g, T, a, grid, memBytes, put, kit });
}
