/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
import type { Container } from 'pixi.js';
import { paintCable } from '@/core/render/cable';
import { box, disc, label, mix } from '@/core/render/ink';
import * as layout from '@/features/board/render/layout/layout';
import { fanStubs, hubHeaders } from './caseMounts';
import { PLUG_TONE, SOCKET_TONE } from './caseTones';
import type { CasePaint } from './casePaint';

// The fan hub in the basement (west of its drive cage), the stubs of the fans' cables and the hub's cables up into the slot in the tray.

/** The controller chip on the hub. */
const mcuRect = (h: layout.Rect): layout.Rect => ({
  x: h.x + h.w / 2 - 80,
  y: h.y + 190,
  w: 160,
  h: 160,
});

export function fanHub(root: Container, p: CasePaint): void {
  const { g, T, edge } = p,
    h = layout.FAN_HUB,
    sl = layout.FAN_SLOT;
  fanTails(p);
  // the slot in the tray the hub's cables go through
  box(g, sl.x, sl.y, sl.w, sl.h, 30, { fill: SOCKET_TONE, stroke: edge, lw: 5, sa: 0.7 });
  substrate(p, h);
  const mcu = mcuRect(h);
  controller(p, mcu);
  root.addChild(
    label('MCU', mcu.x + mcu.w / 2, mcu.y + mcu.h / 2, 40, T.mul, {
      head: true,
      anchor: [0.5, 0.5],
      a: 0.6,
    }),
  );
  fanHeaders(p);
  inputs(p, h);
  lightingOutputs(root, p, h);
  usbHeader(root, p, h);
  passives(p, mcu);
  root.addChild(label('FAN HUB', h.x + 170, h.y + 110, 38, T.mute, { head: true, a: 0.9 }));
  root.addChild(label('FAN + LIGHTING CONTROLLER', h.x + 170, h.y + 330, 26, T.mute, { a: 0.6 }));
  root.addChild(
    label(`${hubHeaders().length} CH`, h.x + h.w - 60, h.y + h.h - 40, 28, T.mute, {
      anchor: [1, 0.5],
      a: 0.7,
    }),
  );
}

/** The fans' cable stubs: a plug on the fan, a short sleeve into the gap, where it goes behind the tray. */
function fanTails({ g, T, edge }: CasePaint): void {
  for (const f of fanStubs()) {
    const x1 = f.x + f.dx * 74,
      y1 = f.y + f.dy * 74;
    paintCable(
      g,
      [
        [f.x, f.y],
        [x1, y1],
      ],
      { w: 22, accent: T.mul },
    );
    const pw = f.dx ? 40 : 48,
      ph = f.dx ? 48 : 40;
    box(g, f.x - (f.dx ? 6 : pw / 2), f.y - (f.dy ? 6 : ph / 2), pw, ph, 6, {
      fill: PLUG_TONE,
      stroke: T.mul,
      lw: 3,
      sa: 0.8,
    });
    disc(g, x1 + f.dx * 8, y1 + f.dy * 8, 12, { fill: SOCKET_TONE, stroke: edge, lw: 3, sa: 0.7 });
  }
}

/** The board itself: its substrate with the mounting screws. */
function substrate({ g, T, wall, cav, edge }: CasePaint, h: layout.Rect): void {
  box(g, h.x + 14, h.y + 20, h.w, h.h, 22, { fill: '#000000', fa: 0.3 });
  box(g, h.x, h.y, h.w, h.h, 22, { fill: mix(cav, wall, 0.25), stroke: edge, lw: 6, sa: 0.85 });
  box(g, h.x + 14, h.y + 14, h.w - 28, h.h - 28, 16, { stroke: edge, lw: 3, sa: 0.4 });
  for (const y of [h.y + 36, h.y + h.h - 36]) {
    for (const x of [h.x + 36, h.x + h.w - 36]) {
      disc(g, x, y, 14, { fill: mix(wall, T.bg, 0.5), stroke: edge, lw: 3, sa: 0.7 });
    }
  }
}

/** The controller: its pins on all four sides, then the package. */
function controller({ g, T }: CasePaint, mcu: layout.Rect): void {
  for (let k = 0; k < 6; k++) {
    const o = mcu.x + 22 + k * 24;
    g.rect(o - 4, mcu.y - 12, 8, 14).rect(o - 4, mcu.y + mcu.h - 2, 8, 14);
  }
  for (let k = 0; k < 6; k++) {
    const o = mcu.y + 22 + k * 24;
    g.rect(mcu.x - 12, o - 4, 14, 8).rect(mcu.x + mcu.w - 2, o - 4, 14, 8);
  }
  g.fill({ color: T.pin, alpha: 0.55 });
  box(g, mcu.x, mcu.y, mcu.w, mcu.h, 8, { fill: SOCKET_TONE, stroke: T.mul, lw: 4, sa: 0.6 });
}

/** One header per case fan. Its cable, a plug on the header and a sleeve up into the slot, is live (`fancords.ts`). */
function fanHeaders({ g, T, edge }: CasePaint): void {
  for (const p of hubHeaders()) {
    box(g, p.x - 40, p.y + 8, 80, 44, 6, { fill: SOCKET_TONE, stroke: edge, lw: 3, sa: 0.8 });
    for (let k = 0; k < 4; k++) {
      g.rect(p.x - 31 + k * 20, p.y + 22, 10, 16);
    }
    g.fill({ color: T.pin, alpha: 0.7 });
  }
}

/** The input header (the cable from the board's SYS_FAN header) and the power plug on the west edge (from the PSU's east face). */
function inputs({ g, T }: CasePaint, h: layout.Rect): void {
  box(g, h.x + 40, h.y + 8, 100, 44, 6, { fill: SOCKET_TONE, stroke: T.mul, lw: 3, sa: 0.7 });
  for (let k = 0; k < 4; k++) {
    g.rect(h.x + 52 + k * 20, h.y + 22, 10, 16);
  }
  g.fill({ color: T.pin, alpha: 0.7 });
  const py = layout.HUB_POWER_Y,
    x0 = layout.PSU_FACE_X;
  paintCable(
    g,
    [
      [x0 + 6, py],
      [h.x - 20, py],
    ],
    { w: 30, accent: T.ld },
  );
  box(g, x0 - 14, py - 46, 36, 92, 8, { fill: SOCKET_TONE, stroke: T.ld, lw: 4, sa: 0.6 }); // the PSU's second socket
  box(g, h.x - 56, py - 50, 64, 100, 8, { fill: PLUG_TONE, stroke: T.ld, lw: 4, sa: 0.85 });
}

/** The lighting side: three addressable-LED outputs along the bottom edge. */
function lightingOutputs(root: Container, { g, T, edge }: CasePaint, h: layout.Rect): void {
  for (let k = 0; k < 3; k++) {
    const ax = h.x + 200 + k * 180,
      ay = h.y + h.h - 130;
    box(g, ax, ay, 150, 56, 6, { fill: SOCKET_TONE, stroke: edge, lw: 3, sa: 0.8 });
    for (let q = 0; q < 3; q++) {
      g.rect(ax + 22 + q * 44, ay + 20, 12, 18);
    }
    g.fill({ color: T.pin, alpha: 0.7 });
    root.addChild(label(`ARGB${k + 1}`, ax + 75, ay + 84, 24, T.mute, { anchor: [0.5, 0.5], a: 0.7 }));
  }
}

function usbHeader(root: Container, { g, T, edge }: CasePaint, h: layout.Rect): void {
  const ux = h.x + h.w - 380,
    uy = h.y + h.h - 150;
  box(g, ux, uy, 280, 84, 6, { fill: SOCKET_TONE, stroke: edge, lw: 3, sa: 0.8 });
  for (let q = 0; q < 5; q++) {
    g.rect(ux + 22 + q * 48, uy + 18, 14, 18);
    g.rect(ux + 22 + q * 48, uy + 48, 14, 18);
  }
  g.fill({ color: T.pin, alpha: 0.7 });
  root.addChild(label('USB 2.0', ux + 140, uy - 24, 24, T.mute, { anchor: [0.5, 0.5], a: 0.7 }));
}

/** A few passives round the controller: the bodies, then their end caps. */
function passives({ g, T }: CasePaint, mcu: layout.Rect): void {
  for (let k = 0; k < 5; k++) {
    g.rect(mcu.x - 260 + k * 50, mcu.y + 40, 30, 18);
    g.rect(mcu.x + mcu.w + 120 + k * 50, mcu.y + 100, 30, 18);
  }
  g.fill({ color: PLUG_TONE, alpha: 0.9 });
  for (let k = 0; k < 5; k++) {
    g.rect(mcu.x - 260 + k * 50, mcu.y + 40, 8, 18).rect(mcu.x - 238 + k * 50, mcu.y + 40, 8, 18);
    g.rect(mcu.x + mcu.w + 120 + k * 50, mcu.y + 100, 8, 18).rect(mcu.x + mcu.w + 142 + k * 50, mcu.y + 100, 8, 18);
  }
  g.fill({ color: T.pin, alpha: 0.6 });
}
