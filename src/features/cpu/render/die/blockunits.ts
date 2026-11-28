/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */

// The symbols of the units that work on values: the ALU, the multiplier, the load and store unit, the checks between instructions, the branch.

import type { BlockKind } from '../core/cpuplan';
import * as blockkit from './blockkit';
import { bundleGeom, deviceGeom, forwardGeom, hazardGeom } from './glyphgeom';

type Draw = blockkit.SymbolDraw;

/** The notched trapezoid: operands A and B in, the operation in on top, the result out. */
function alu({ a: { x, y, w, h }, kit: { rect, stub, poly }, put }: Draw): void {
  const ah = Math.min(h, 56),
    ay = y + (h - ah) / 2,
    aw = Math.min(w * 0.5, 88),
    ax = x + w * 0.2;
  poly(blockkit.aluPoly({ x: ax, y: ay, w: aw, h: ah }));
  // the operands arrive on one bus (the pin the wires run into) that feeds A and B
  stub(ax - 18, ay + ah * 0.2, ax, ay + ah * 0.2);
  put('A', ax - 9, ay + ah * 0.2 - 5, 6);
  stub(ax - 18, ay + ah * 0.8, ax, ay + ah * 0.8);
  put('B', ax - 9, ay + ah * 0.8 + 5, 6);
  stub(ax - 18, ay + ah * 0.2, ax - 18, ay + ah * 0.8);
  stub(ax + aw, ay + ah / 2, ax + aw + 8, ay + ah / 2);
  rect(ax + aw + 8, ay + ah * 0.3, Math.min(40, x + w - (ax + aw + 8)), ah * 0.4);
  put('out', ax + aw + 8 + Math.min(40, x + w - (ax + aw + 8)) / 2, ay + ah / 2, 7);
  put('op', ax + aw * 0.55, ay + ah * 0.5, 7);
}

/** Partial products added up in a triangle. */
function mul({ a: { x, y, w, h }, kit: { solid, soft, rect, stub }, put }: Draw): void {
  const rows = Math.max(3, Math.min(7, Math.floor(h / 7))),
    cell = Math.min(6, (h - 2) / rows, (w * 0.5) / rows);
  for (let r = 0; r < rows; r++) {
    for (let k = 0; k <= r; k++) {
      rect(x + 8 + k * (cell + 1.5), y + 1 + r * (cell + 1.5), cell, cell, k === r ? solid : soft);
    }
  }
  stub(x + 2, y + h / 2, x + 8, y + h / 2);
  stub(x + 12 + rows * (cell + 1.5), y + h / 2, x + w * 0.62, y + h / 2);
  rect(x + w * 0.62, y + h / 2 - 8, Math.min(60, w * 0.3), 16);
  put('a × b', x + w * 0.62 + Math.min(60, w * 0.3) / 2, y + h / 2, 7);
}

/** The address adder, then the older loads and stores that are waiting. */
function lsu({ a: { x, y, w, h }, kit: { solid, soft, rect, stub, adder }, put }: Draw): void {
  const r = Math.min(h / 2.4, 14),
    cx = x + r + 10;
  adder({ cx, cy: y + h / 2, r }, ['', '']);
  stub(cx - r - 12, y + h / 2 - r * 0.55, cx - r - 12, y + h / 2 + r * 0.55);
  stub(cx - r - 12, y + h / 2 - r * 0.55, cx - r - 7, y + h / 2 - r * 0.55);
  stub(cx - r - 12, y + h / 2 + r * 0.55, cx - r - 7, y + h / 2 + r * 0.55);
  const qx = cx + r + 14,
    qw = x + w - qx,
    n = 4,
    sw = (qw - (n - 1) * 3) / n,
    sh = Math.min(12, (h - 6) / 2);
  for (let q = 0; q < 2; q++) {
    for (let k = 0; k < n; k++) {
      rect(qx + k * (sw + 3), y + h / 2 - sh - 1.5 + q * (sh + 3), sw, sh, q === 1 ? solid : soft);
    }
  }
  put('load', qx - 11, y + h / 2 - sh / 2 - 1.5, 6);
  put('store', qx - 12, y + h / 2 + sh / 2 + 1.5, 6);
}

/** The destination of the instruction ahead against the sources of the one behind: equal means wait. */
function hazard({ g, a, kit: { soft, line, rect, stub }, put }: Draw): void {
  const gz = hazardGeom(a);
  rect(gz.rd.x, gz.rd.y, gz.rd.w, gz.rd.h, soft);
  put('rd', gz.rd.x + gz.rd.w / 2, gz.rd.y + gz.rd.h / 2, 6);
  rect(gz.rs.x, gz.rs.y, gz.rs.w, gz.rs.h, soft);
  put('rs', gz.rs.x + gz.rs.w / 2, gz.rs.y + gz.rs.h / 2, 6);
  stub(gz.bx, gz.rd.y + gz.rd.h / 2, gz.rd.x, gz.rd.y + gz.rd.h / 2);
  stub(gz.bx, gz.rs.y + gz.rs.h / 2, gz.rs.x, gz.rs.y + gz.rs.h / 2);
  stub(gz.bx, gz.rd.y + gz.rd.h / 2, gz.bx, gz.rs.y + gz.rs.h / 2);
  stub(gz.rd.x + gz.rd.w, gz.rd.y + gz.rd.h / 2, gz.cx - gz.r * 0.7, gz.cy - gz.r * 0.4);
  stub(gz.rs.x + gz.rs.w, gz.rs.y + gz.rs.h / 2, gz.cx - gz.r * 0.7, gz.cy + gz.r * 0.4);
  g.circle(gz.cx, gz.cy, gz.r).fill({ color: soft }).stroke({ width: 1.3, color: line });
  put('=?', gz.cx, gz.cy, 7);
  stub(gz.cx + gz.r, gz.cy, gz.lamp.x, gz.cy);
  rect(gz.lamp.x, gz.lamp.y, gz.lamp.w, gz.lamp.h, soft);
  put('stall', gz.lamp.x + gz.lamp.w / 2, gz.lamp.y + gz.lamp.h / 2, 7);
}

/** Two multiplexers, one for each operand, choosing the register file, the result ahead or the one before it. */
function forward({ a, kit: { stub, mux }, put }: Draw): void {
  const gf = forwardGeom(a);
  stub(gf.busx, a.y + a.h * 0.1, gf.busx, a.y + a.h * 0.9);
  for (const [k, m] of gf.muxes.entries()) {
    mux({ x: m.mx, y: m.my, w: m.mw, h: m.mh }, ['', '', '']);
    for (let j = 0; j < 3; j++) {
      const iy = m.my + m.mh * ((j + 0.5) / 3);
      stub(gf.busx, iy, m.mx - 7, iy);
    }
    put(k === 0 ? 'A' : 'B', m.mx + m.mw * 0.55, m.my + m.mh / 2, 8);
    stub(m.mx + m.mw + 7, m.my + m.mh / 2, gf.xo, m.my + m.mh / 2);
  }
  const [first, second] = gf.muxes;
  if (first && second) {
    stub(gf.xo, first.my + first.mh / 2, gf.xo, second.my + second.mh / 2);
  }
  stub(gf.xo, a.y + a.h / 2, a.x + a.w, a.y + a.h / 2);
}

/** The two instructions looked at together: independent and not both memory, or only the first goes. */
function bundle({ a, kit: { solid, soft, rect, stub }, put }: Draw): void {
  const gb = bundleGeom(a);
  rect(gb.box.x, gb.box.y, gb.box.w, gb.box.h, soft);
  put('pair?', gb.box.x + gb.box.w / 2, gb.box.y + gb.box.h / 2, 8);
  for (const [k, l] of gb.lanes.entries()) {
    stub(gb.box.x + gb.box.w, gb.box.y + gb.box.h * (k === 0 ? 0.25 : 0.75), l.x, l.y + l.h / 2);
    rect(l.x, l.y, l.w, l.h, solid);
    put(k === 0 ? 'lane 0' : 'lane 1', l.x + l.w / 2, l.y + l.h / 2, 7);
    stub(l.x + l.w, l.y + l.h / 2, gb.xo, l.y + l.h / 2);
  }
  const [first, second] = gb.lanes;
  if (first && second) {
    stub(gb.xo, first.y + first.h / 2, gb.xo, second.y + second.h / 2);
  }
  stub(gb.xo, a.y + a.h / 2, a.x + a.w, a.y + a.h / 2);
}

/** Is the address in the device window? Yes: to the bus past the cache. No: the cache as usual. */
function mmio({ a, kit: { stub, poly }, put }: Draw): void {
  const gd = deviceGeom(a);
  poly([gd.cx - gd.rx, gd.cy, gd.cx, gd.cy - gd.ry, gd.cx + gd.rx, gd.cy, gd.cx, gd.cy + gd.ry]);
  put('device?', gd.cx, gd.cy, 6.5);
  stub(a.x, gd.cy, gd.cx - gd.rx, gd.cy);
  stub(gd.cx, gd.cy - gd.ry, gd.cx, gd.upY);
  stub(gd.cx, gd.upY, a.x + a.w * 0.72, gd.upY);
  put('no: cache', a.x + a.w * 0.86, gd.upY, 6);
  stub(gd.cx, gd.cy + gd.ry, gd.cx, gd.downY);
  stub(gd.cx, gd.downY, a.x + a.w, gd.downY);
  put('yes', a.x + a.w * 0.62, gd.downY - 5, 6);
}

/** Two values compared: equal, less, less unsigned -> taken. */
function branch({ a: { x, y, w, h }, kit: { rect, stub, poly }, put }: Draw): void {
  const bh = Math.min(h, 40),
    by = y + (h - bh) / 2,
    bw = Math.min(w * 0.4, 56),
    bx = x + w * 0.25;
  poly([bx, by, bx + bw, by + bh * 0.2, bx + bw, by + bh * 0.8, bx, by + bh]);
  put('cmp', bx + bw * 0.45, by + bh / 2, 7);
  stub(bx - 14, by + bh * 0.25, bx, by + bh * 0.25);
  stub(bx - 14, by + bh * 0.75, bx, by + bh * 0.75);
  stub(bx - 14, by + bh * 0.25, bx - 14, by + bh * 0.75);
  stub(bx + bw, by + bh / 2, bx + bw + 8, by + bh / 2);
  rect(bx + bw + 8, by + bh / 2 - 6, 24, 12);
  put('taken', bx + bw + 20, by + bh / 2, 6);
}

export const UNIT_SYMBOLS: Partial<Record<BlockKind, (d: Draw) => void>> = {
  alu,
  mul,
  lsu,
  hazard,
  forward,
  bundle,
  mmio,
  branch,
};
