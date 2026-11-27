/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
// The small stuff that makes the drawing a real board: decoupling by the socket and the chipset, the BIOS chip, the header corner with its
// controller, the crystals, the top board's debug display and RGB strip.

import { box, label, mix } from '@/core/render/ink';
import { chip, padsAt, shadow } from './boardParts';
import type { Scene } from './boardScene';
import { header } from './connectorParts';
import type { Rect } from './layout/layout';
import { xtalPads } from './layout/pins';
import { smd } from './passiveParts';

/** The BIOS flash west of the chipset (its SPI lanes are the `spi` bus), the I/O controller and every header (the `hdr` bus), the
 * regulators' controllers. */
function controllers(sc: Scene): void {
  const { T, geo } = sc;
  chip(sc, geo.bios, { legs: 4, pitch: 26, text: 'BIOS', size: 30, accent: T.mul });
  chip(sc, geo.sio, { legs: 4, pitch: 26, text: 'SIO', size: 40, accent: T.mul });
  chip(sc, geo.dpwm, { legs: 6, pitch: 26, text: 'PWM', size: 46, accent: T.mul });
  for (const h of geo.hdrs) {
    header(sc, h);
  }
}

/** The reference crystals (24 MHz for the CPU, 25 MHz for the chipset): a metal can with two pads, the clock lanes land on them. */
function crystals(sc: Scene): void {
  const { g, T, P, labels, geo } = sc;
  for (const [r, edge, half, txt] of [
    [geo.xtalCpu, 'n', 10, '24M'],
    [geo.xtalPch, 's', 13, '25M'],
  ] as const) {
    shadow(sc, r, { r: 10, off: 8, a: 0.3 });
    box(g, r.x, r.y, r.w, r.h, 12, { fill: mix(P.panel, T.alu, 0.18), stroke: T.alu, lw: 4, sa: 0.55 });
    g.rect(r.x + 8, r.y + 6, r.w - 16, 5).fill({ color: '#ffffff', alpha: 0.1 });
    padsAt(sc, xtalPads(r, edge, half), { w: 14, h: 12 });
    const dy = edge === 'n' ? 6 : -6;
    labels.addChild(label(txt, r.x + r.w / 2, r.y + r.h / 2 + dy, 24, P.silk, { anchor: [0.5, 0.5], a: 0.8 }));
  }
}

/** The RGB strip along the bottom edge. */
function rgbStrip({ g, T }: Scene, r: Rect): void {
  const n = 44;
  for (let k = 0; k < n; k++) {
    const x = r.x + (k * r.w) / (n - 1),
      col = mix(T.alu, T.br, k / (n - 1)),
      y = r.y + r.h / 2;
    g.circle(x, y, 22).fill({ color: col, alpha: 0.12 });
    g.circle(x, y, 9).fill({ color: col, alpha: 0.85 });
  }
}

/** The segments of a seven-segment digit. */
const SEGMENTS = [
  [10, 10, 70, 10],
  [10, 70, 70, 10],
  [10, 130, 70, 10],
  [4, 18, 10, 50],
  [74, 18, 10, 50],
  [4, 78, 10, 50],
  [74, 78, 10, 50],
] as const;

/** A two-digit debug display under the chipset (its four lanes come from the chipset's south legs). */
function debugDisplay({ g, T, P, labels }: Scene, d: Rect): void {
  box(g, d.x, d.y, d.w, d.h, 10, { fill: '#05070b', stroke: P.edge, lw: 5 });
  for (let k = 0; k < 2; k++) {
    const ox = d.x + 24 + k * 134;
    for (const [a, b, w, h] of SEGMENTS) {
      g.rect(ox + a, d.y + 14 + b * 0.82, w, h);
    }
  }
  g.fill({ color: T.ld, alpha: 0.4 });
  labels.addChild(label('DEBUG', d.x + d.w / 2, d.y + d.h + 30, 28, P.silk, { anchor: [0.5, 0.5] }));
}

export function drawExtras(sc: Scene): void {
  const { geo } = sc;
  for (const p of geo.passives) {
    smd(sc, { ...p, a: 0.85 });
  }
  controllers(sc);
  crystals(sc);
  if (geo.rgb) {
    rgbStrip(sc, geo.rgb);
  }
  if (geo.dbg) {
    debugDisplay(sc, geo.dbg);
  }
}
