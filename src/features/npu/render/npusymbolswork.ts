import type { Rect } from '../../cpu/render/core/cpuplan';
import { must } from '../../cpu/sim/must';
import { NPU_CELL_WORDS } from '../sim/port';
import { arrayGeom, memGeom, postGeom } from './npugeom';
import { arrow, box, lab, outline, softCells } from './npupen';
import type * as npupenTypes from './npupen';
import { REGION_KINDS } from './npuregions';

type NpuPen = npupenTypes.NpuPen;

// The symbols of the AI card's die the results pass through: the array, the bias and relu stage and card memory.

/** The multiply inside a cell, a small cross in its corner (the product goes into the sum the cell holds). */
function cross({ g, kit }: NpuPen, r: Rect): void {
  const s = Math.min(3, r.w * 0.07),
    mx = r.x + 2 + s,
    my = r.y + 2 + s;
  g.moveTo(mx - s, my - s)
    .lineTo(mx + s, my + s)
    .moveTo(mx + s, my - s)
    .lineTo(mx - s, my + s)
    .stroke({ width: 1, color: kit.line, alpha: 0.8 });
}

export function arraySymbol(p: NpuPen): void {
  const { a, kit } = p,
    q = arrayGeom(a, p.grid);
  for (const [k, r] of q.cells.entries()) {
    box(p, r, kit.soft);
    outline(p, r);
    if (r.w >= 20) {
      cross(p, r);
    }
    const east = must(q.east[k], 'array stub'),
      south = must(q.south[k], 'array stub');
    kit.stub(east.x, east.y + 1.5, east.x + east.w, east.y + 1.5);
    kit.stub(south.x + 1.5, south.y, south.x + 1.5, south.y + south.h);
  }
  for (const r of q.rowIn) {
    arrow(p, [r.x, r.y + 1.5], [r.x + r.w, r.y + 1.5]);
  }
  for (const r of q.colIn) {
    arrow(p, [r.x + 1.5, r.y], [r.x + 1.5, r.y + r.h]);
  }
  lab(p, 'A', { x: a.x, y: a.y + a.h / 2, size: 8 });
  lab(p, 'B', { x: a.x + a.w / 2, y: a.y + 4, size: 8 });
  outline(p, q.cap);
}

export function postSymbol(p: NpuPen): void {
  const { kit, put } = p,
    q = postGeom(p.a, p.grid);
  for (const r of [q.inRow, q.outRow]) {
    box(p, r.box, kit.soft);
    outline(p, r.box);
    softCells(p, r.cells);
  }
  arrow(p, [q.inRow.box.x + q.inRow.box.w, q.cy], [q.add.cx - q.add.r - 1, q.cy]);
  kit.adder(q.add, []);
  lab(p, 'bias', { x: q.add.cx - 9, y: q.cy - q.h / 2 - 5, size: 7 });
  arrow(p, [q.add.cx + q.add.r + 7, q.cy], [q.relu.x - 1, q.cy]);
  box(p, q.relu, kit.solid);
  outline(p, q.relu);
  put('max(0, x)', q.relu.x + q.relu.w / 2, q.cy, Math.min(7, q.relu.w / 8));
  arrow(p, [q.relu.x + q.relu.w, q.cy], [q.outRow.box.x - 1, q.cy]);
}

export function cardMemSymbol(p: NpuPen): void {
  const { g, T, a, kit } = p,
    q = memGeom(a, p.memBytes);
  softCells(p, q.cells);
  outline(p, q.map);
  lab(p, `card memory, a cell per ${NPU_CELL_WORDS} words`, { x: a.x, y: a.y + 5, size: 7.5 });
  // the readout of what is read and written (the RAM sticks' key: a cyan outline reads, a magenta one writes), then the key of the colours
  const readouts: [Rect, string][] = [
    [q.rd, T.alu],
    [q.wr, T.br],
  ];
  for (const [r, col] of readouts) {
    box(p, r, kit.soft);
    outline(p, r);
    g.roundRect(r.x + 3, r.y + 3, 9, r.h - 6, 1.5).stroke({ width: 1.5, color: col });
  }
  let kx = q.key.x;
  for (const k of REGION_KINDS) {
    // oxlint-disable-next-line unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill
    g.roundRect(kx, q.key.y + 2, 8, 8, 2).fill({ color: T[k.color] });
    lab(p, k.name, { x: kx + 11, y: q.key.y + 6, size: 7 });
    kx += 11 + k.name.length * 4.6 + 12;
  }
}
