/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
// The static casing of a drive (`driveArt`): a hard disk, a 2.5" SATA SSD or an M.2 stick.

import { Container, Graphics } from 'pixi.js';
import { box, disc, label, mix } from '@/core/render/ink';
import type { Theme } from '@/core/render/theme';
import type * as boardLayout from '../../board/render/layout/layout';
import * as drives from './drives';
import { nvmeParts } from './nvme';

/** The casing to draw: the drive's kind, its slot and the capacity written on it. */
export interface Casing {
  kind: drives.DriveKind;
  slot: string;
  capLabel: string;
}

/** What a SATA casing is drawn into: the container for its labels and the graphics for the rest, in design coordinates. */
interface Sheet {
  T: Theme;
  root: Container;
  g: Graphics;
  b: boardLayout.Rect;
  capLabel: string;
}

/** The four screws of a casing, `inset` in from its corners. */
function screws({ T, g, b }: Sheet, inset: number, r: number): void {
  for (const sx of [b.x + inset, b.x + b.w - inset]) {
    for (const sy of [b.y + inset, b.y + b.h - inset]) {
      disc(g, sx, sy, r, { fill: mix(T.line, '#000000', 0.4) });
    }
  }
}

/** The gold fingers in the socket (west of the PCB), the M key's gap in them. */
function nvmeFingers(T: Theme, g: Graphics, b: boardLayout.Rect): void {
  const pads = 38,
    pitch = 11.5,
    y0 = b.y + (b.h - pads * pitch) / 2;
  for (let i = 0; i < pads; i++) {
    if (i < 29 || i > 32) {
      g.rect(b.x - drives.NVME_FINGERS, y0 + i * pitch, drives.NVME_FINGERS + 16, pitch - 4);
    }
  }
  g.fill({ color: T.pin, alpha: 0.9 });
}

/** The finned spreader, gunmetal as the board's sinks. */
function nvmeSink(g: Graphics, sp: boardLayout.Rect): void {
  const fins = Math.floor((sp.w - 80) / 50) + 1;
  box(g, sp.x, sp.y, sp.w, sp.h, 10, { fill: '#3d4249', stroke: '#8d939b', lw: 4, sa: 0.6 });
  for (let k = 0; k < fins; k++) {
    g.moveTo(sp.x + 40 + k * 50, sp.y + 14).lineTo(sp.x + 40 + k * 50, sp.y + sp.h - 14);
  }
  g.stroke({ width: 6, color: '#000000', alpha: 0.3 });
}

/**
 * M.2 2280 stick lying along the slot: gold fingers in the socket (west), the controller and its passives by them, a finned spreader over the DRAM
 * and the NAND, a notch at the east end where the standoff's screw holds it down.
 */
function nvmeCasing(T: Theme, g: Graphics, b: boardLayout.Rect): void {
  const p = nvmeParts(b),
    pcb = '#142330';
  box(g, b.x + 8, b.y + 12, b.w, b.h, 12, { fill: '#000000', fa: 0.28 });
  g.roundRect(b.x, b.y, b.w, b.h, 12)
    .fill({ color: pcb })
    .stroke({ width: 5, color: mix(pcb, '#ffffff', 0.25), alpha: 0.8 });
  g.circle(b.x + b.w, b.y + b.h / 2, 40).fill({ color: '#05070c' }); // the notch (the screw sits in it)
  nvmeFingers(T, g, b);
  for (const r of [p.dram, ...p.nand]) {
    box(g, r.x, r.y, r.w, r.h, 6, { fill: '#10151e', stroke: T.line, lw: 3 });
  }
  const c = p.ctrl;
  box(g, c.x, c.y, c.w, c.h, 8, { fill: mix('#10151e', T.alu, 0.12), stroke: T.alu, lw: 3, sa: 0.5 }); // controller
  disc(g, c.x + 34, c.y + c.h - 34, 9, { fill: T.alu, fa: 0.5 });
  // its decoupling: a column west of it, a row south of it
  for (let k = 0; k < 6; k++) {
    g.rect(b.x + 40, c.y + 10 + k * 48, 36, 20).rect(c.x + 20 + k * 46, c.y + c.h + 22, 20, 36);
  }
  g.fill({ color: '#8a6a4a' });
  nvmeSink(g, p.sink);
}

/** SATA data and power connectors on the west edge of the casing (design coordinates, the cell's corner at 0, 0). */
function connectors(T: Theme, g: Graphics): void {
  box(g, -4, 112, 52, 46, 6, { fill: '#0b0f18', stroke: T.line, lw: 3 });
  g.rect(8, 124, 28, 8).rect(8, 140, 28, 8).fill({ color: T.pin, alpha: 0.8 });
  box(g, -4, 300, 52, 118, 6, { fill: '#0b0f18', stroke: T.line, lw: 3 });
  for (let i = 0; i < 5; i++) {
    g.rect(8, 312 + i * 21, 28, 9);
  }
  g.fill({ color: T.pin, alpha: 0.8 });
}

function hddCasing(sheet: Sheet): void {
  const { T, root, g, b, capLabel } = sheet;
  box(g, b.x + 10, b.y + 14, b.w, b.h, 18, { fill: '#000000', fa: 0.25 });
  box(g, b.x, b.y, b.w, b.h, 18, { fill: drives.metal(T), stroke: mix(T.line, T.mute, 0.5), lw: 7 });
  g.rect(b.x + 14, b.y + 14, b.w - 28, 10).fill({ color: '#ffffff', alpha: 0.06 });
  // platter bay (the platter and head arm are drawn live above this)
  disc(g, b.x + 235, b.y + 222, 200, { fill: '#0d121c', stroke: mix(T.line, T.mute, 0.4), lw: 6 });
  // label sticker
  box(g, b.x + 465, b.y + 40, 150, 360, 10, { fill: '#d6dcec', fa: 0.82, stroke: T.line, lw: 3 });
  g.rect(b.x + 485, b.y + 62, 110, 12)
    .rect(b.x + 485, b.y + 90, 70, 12)
    .fill({ color: '#334', alpha: 0.5 });
  root.addChild(label(capLabel, b.x + 540, b.y + 200, 52, '#243', { anchor: [0.5, 0.5], head: true, a: 0.9 }));
  root.addChild(label('HDD', b.x + 540, b.y + 330, 40, '#445', { anchor: [0.5, 0.5], a: 0.8 }));
  screws(sheet, 36, 11);
}

/** SATA SSD: slim 2.5" casing with a window onto the PCB: controller, NAND, a status LED. */
function ssdCasing(sheet: Sheet): void {
  const { T, root, g, b, capLabel } = sheet,
    ink = '#e2eaff';
  box(g, b.x + 8, b.y + 12, b.w, b.h, 22, { fill: '#000000', fa: 0.25 });
  box(g, b.x, b.y, b.w, b.h, 22, { fill: drives.metal(T), stroke: mix(T.line, T.mute, 0.5), lw: 7 });
  g.rect(b.x + 18, b.y + 14, b.w - 36, 8).fill({ color: '#ffffff', alpha: 0.06 });
  const w = { x: b.x + 40, y: b.y + 70, w: 300, h: 204 };
  box(g, w.x, w.y, w.w, w.h, 10, { fill: '#142330', stroke: T.line, lw: 4 });
  box(g, w.x + 24, w.y + 28, 100, 100, 8, { fill: '#10151e', stroke: T.mul, lw: 4, sa: 0.9 }); // controller
  g.rect(w.x + 160, w.y + 30, 112, 56)
    .rect(w.x + 160, w.y + 112, 112, 56)
    .fill({ color: '#10151e' });
  g.stroke({ width: 3, color: T.line });
  for (let i = 0; i < 8; i++) {
    g.rect(w.x + 40 + i * 28, w.y + w.h - 26, 14, 14);
  }
  g.fill({ color: T.pin, alpha: 0.7 });
  root.addChild(label('SSD', b.x + 420, b.y + 120, 56, ink, { anchor: [0.5, 0.5], head: true, a: 0.75 }));
  root.addChild(label(capLabel, b.x + 420, b.y + 215, 40, ink, { anchor: [0.5, 0.5], a: 0.6 }));
  screws(sheet, 24, 8);
}

/** Static casing, centred nowhere: drawn straight in world coordinates. */
export function driveArt(T: Theme, { kind, slot, capLabel }: Casing): Container {
  const root = new Container();
  const g = new Graphics();
  root.addChild(g);
  if (kind === 'ssd-nvme') {
    nvmeCasing(T, g, drives.driveBody(kind, slot));
    return root;
  }
  // a SATA drive is drawn at its design size from the cell's corner and scaled to the cell of the cage
  const cell = drives.slotRect(slot),
    sheet: Sheet = { T, root, g, b: drives.bodyLocal(kind), capLabel };
  root.position.set(cell.x, cell.y);
  root.scale.set(drives.driveScale());
  connectors(T, g);
  if (kind === 'hdd') {
    hddCasing(sheet);
  } else {
    ssdCasing(sheet);
  }
  return root;
}
