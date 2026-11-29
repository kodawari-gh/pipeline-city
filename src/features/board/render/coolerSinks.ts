/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
import type { Graphics } from 'pixi.js';
import * as layout from './layout/layout';
import { box, disc, lgrad, mix, rgrad } from '@/core/render/ink';
import { fitting, metals, screw } from './coolerHardware';
import type * as frames from './radiatorFrame';
import { tube, tubeRoutes } from './tubes';
import type { Theme } from '@/core/render/theme';

// The bodies of the three cooler looks (docs/render/board.md "Cooler"), drawn on the mounting plate by `coolerArt` (cooler.ts).

/** What a cooler's drawing steps share: the theme, the plate's graphics and the look's accent colour. */
export interface CoolerSketch {
  T: Theme;
  g: Graphics;
  accent: string;
}

/** The radius of the stock cooler's ring of vanes: the fan blows down into them and the air leaves sideways at this distance. */
export const STOCK_VANES_R = 630;

/** The round fan (or the loop's pump impeller) of the stock cooler and the loop: its blade length and count. The art and the airflow lens both read these. */
export const COOLER_FANS = { stock: { r: 300, blades: 7 }, liquid: { r: 360, blades: 5 } } as const;

/** The radius of the bezel round the stock cooler's fan. */
export const STOCK_BEZEL_R = 350;

/** A tower fan, seen edge-on: a slab on an end of the cooler, as tall as its fins. Both blow west: spot 0 on the east end pushes through the fins, spot 1 on the west end pulls. */
export const towerFanRect = (spot = 0): layout.Rect => ({
  x: spot ? layout.COOLER.x + 40 : layout.COOLER.x + layout.COOLER.w - 40 - 170,
  y: layout.COOLER.y + 50,
  w: 170,
  h: layout.COOLER.h - 160,
});

const LIT = { color: '#ffffff', alpha: 0.1 };

/** The middle of the mounting plate, the centre of the round coolers. */
export function plateCentre(): frames.Pt {
  const c = layout.COOLER;
  return [c.x + c.w / 2, c.y + c.h / 2];
}

/** A screw near each corner of the plate. */
function cornerScrews({ T, g }: CoolerSketch): void {
  const c = layout.COOLER;
  for (const x of [c.x + 100, c.x + c.w - 100]) {
    for (const y of [c.y + 100, c.y + c.h - 100]) {
      screw(g, T, { x, y, r: 34 });
    }
  }
}

/** The mounting plate with its drop shadow and a lit top edge. */
export function drawPlate({ T, g, accent }: CoolerSketch): void {
  const c = layout.COOLER,
    m = metals(T);
  box(g, c.x + 14, c.y + 22, c.w, c.h, 60, { fill: '#000000', fa: 0.32 });
  g.roundRect(c.x, c.y, c.w, c.h, 60)
    .fill(lgrad(mix(m.metal, '#ffffff', 0.08), mix(m.lo, '#000000', 0.2), { to: [1, 1] }))
    .stroke({ width: 10, color: mix(T.line, accent, 0.6) });
  g.rect(c.x + 60, c.y + 12, c.w - 120, 8).fill(LIT);
}

/** The radial vanes of the stock heatsink, each turned by `turn` radians. */
function vanes(g: Graphics, turn: number): void {
  const [cx, cy] = plateCentre(),
    R = STOCK_VANES_R;
  for (let k = 0; k < 40; k++) {
    const a = (k / 40) * Math.PI * 2 - turn;
    g.moveTo(cx + Math.cos(a) * 340, cy + Math.sin(a) * 340).lineTo(
      cx + Math.cos(a) * (R - 14),
      cy + Math.sin(a) * (R - 14),
    );
  }
}

/** An aluminium heatsink: a ring of radial vanes round a small fan, held by push pins. */
export function drawStockSink(s: CoolerSketch): void {
  const { T, g } = s,
    m = metals(T),
    [cx, cy] = plateCentre(),
    R = STOCK_VANES_R;
  disc(g, cx + 8, cy + 14, R, { fill: '#000000', fa: 0.3 });
  disc(g, cx, cy, R, { fill: m.lo, stroke: mix(T.line, m.metal, 0.5), lw: 8 });
  vanes(g, 0);
  g.stroke({ width: 26, color: m.metal });
  vanes(g, 0.02);
  g.stroke({ width: 7, color: m.hi, alpha: 0.75 });
  disc(g, cx, cy, STOCK_BEZEL_R, { fill: T.sub, stroke: m.metal, lw: 12 });
  cornerScrews(s);
}

/** The tower's fin stack, with copper heat pipes standing through it. */
function drawFins({ T, g }: CoolerSketch, fin: layout.Rect): void {
  const m = metals(T);
  g.roundRect(fin.x, fin.y, fin.w, fin.h, 16)
    .fill(m.lo)
    .stroke({ width: 5, color: mix(T.line, m.metal, 0.5) });
  const pitch = 40,
    rail = 22;
  for (let y = fin.y + 14; y + rail < fin.y + fin.h - 8; y += pitch) {
    g.roundRect(fin.x + 12, y, fin.w - 24, rail, 6);
  }
  g.fill(lgrad(m.hi, m.metal, { to: [0, 1] }));
  for (let y = fin.y + 14; y + rail < fin.y + fin.h - 8; y += pitch) {
    g.moveTo(fin.x + 20, y + 4).lineTo(fin.x + fin.w - 20, y + 4);
  }
  g.stroke({ width: 3, color: '#ffffff', alpha: 0.2 });
  for (let k = 0; k < 3; k++) {
    const px = fin.x + fin.w * (0.2 + k * 0.28);
    g.moveTo(px, fin.y + 24)
      .lineTo(px, fin.y + fin.h - 24)
      .stroke({ width: 30, color: '#c0793a', cap: 'round' });
    g.moveTo(px - 6, fin.y + 30)
      .lineTo(px - 6, fin.y + fin.h - 30)
      .stroke({ width: 7, color: '#ffffff', alpha: 0.28, cap: 'round' });
  }
}

/** A stack of fins with the fan on its east end, edge-on, blowing west along the fin channels: all but the blades, which slide along `slab`. */
export function drawTowerSink(s: CoolerSketch): layout.Rect {
  const { T, g, accent } = s,
    c = layout.COOLER,
    m = metals(T),
    slab = towerFanRect();
  drawFins(s, { x: c.x + 40, y: c.y + 50, w: slab.x - 24 - (c.x + 40), h: c.h - 160 });
  box(g, c.x + 30, c.y + c.h - 100, c.w - 60, 70, 20, { fill: m.metal, stroke: mix(T.line, m.metal, 0.5), lw: 5 });
  g.rect(c.x + 70, c.y + c.h - 94, c.w - 140, 6).fill(LIT);
  // the fan's frame; the blades (an `EdgeFan`, as on the case's fans) slide along it
  box(g, slab.x + 10, slab.y + 16, slab.w, slab.h, 30, { fill: '#000000', fa: 0.3 });
  box(g, slab.x, slab.y, slab.w, slab.h, 30, { fill: T.sub, stroke: accent, lw: 8, sa: 0.9 });
  return slab;
}

/** The pump's round face: a bright diamond-cut edge round the brushed cap and a small dark boss in a polished bevel. */
function drawPumpCap({ g, accent }: CoolerSketch): void {
  const [cx, cy] = plateCentre();
  disc(g, cx + 12, cy + 20, 548, { fill: '#000000', fa: 0.35 });
  g.circle(cx, cy, 548)
    .fill('#3a3f48')
    .stroke({ width: 8, color: mix('#14161b', accent, 0.35) });
  g.circle(cx, cy, 528).fill(lgrad('#dfe3e8', '#8a9099', { to: [1, 1] }));
  g.circle(cx, cy, 500).fill(rgrad('#a3a8b1', '#4e535c', { centre: [0.38, 0.32], radius: 0.75 }));
  for (const rr of [440, 380, 310, 190, 140]) {
    g.circle(cx, cy, rr);
  }
  g.stroke({ width: 2, color: '#ffffff', alpha: 0.07 });
  g.circle(cx, cy, 240).stroke({ width: 5, color: '#000000', alpha: 0.32 });
  g.circle(cx, cy, 246).stroke({ width: 3, color: '#ffffff', alpha: 0.16 });
  disc(g, cx, cy, 100, { fill: '#2a2d34', stroke: '#c4c9d1', lw: 14 });
}

/**
 * A pump head on a bracket, as the 3D one: a dark anodised body, the thin light ring at its rim, the cap, the two tube ports on its north
 * side. The impeller is inside, unseen. With `rad` the two tubes run to the radiator.
 */
export function drawPumpHead(s: CoolerSketch, rad: frames.RadiatorFit | null): void {
  const { T, g, accent } = s,
    m = metals(T),
    [cx, cy] = plateCentre();
  disc(g, cx, cy, 590, { fill: mix(m.lo, '#000000', 0.45), stroke: mix(T.line, m.metal, 0.5), lw: 6 });
  cornerScrews(s);
  if (rad) {
    // two tubes up from the ports to the radiator the player bolted on, nested so they do not cross
    const [ta, tb] = tubeRoutes(rad, [cx - 120, -520], [cx + 120, -520]);
    tube(g, T, { pts: ta, tint: accent });
    tube(g, T, { pts: tb, tint: accent });
  }
  drawPumpCap(s);
  for (const sx of [-120, 120]) {
    fitting(g, T, { x: cx + sx, y: cy - 528, dir: -1 });
  }
}
