/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
// The exterior's chassis: the feet and shadow, the brushed body and the top panel with its vents and LED window.
import { box, label, lgrad } from '@/core/render/ink';
import * as layout from '@/features/board/render/layout/layout';
import { CASE_LOOK } from '../desk/props/case';
import * as decor from './casedecor';
import { bevel, brush } from './exteriorkit';
import type * as kitTypes from './exteriorkit';

const FOOT_W: Record<decor.CaseKind, number> = { oem: 190, matte: 300, gamer: 300, show: 600 };
const BEVEL: Partial<Record<decor.CaseKind, number>> = { matte: 0.4, oem: 0.3 };

/** The dim print of the labels on the chassis. */
export const dimInk = (kind: decor.CaseKind): string => (kind === 'oem' ? '#959aa3' : '#8d9bc4');

function foot({ g, c, kind }: kitTypes.Art, fx: number): void {
  const fy = layout.CASE.y + layout.CASE.h - 40,
    fw = FOOT_W[kind];
  if (kind === 'gamer') {
    // two flat rubber rails, as on the matte case
    box(g, fx, fy, fw, 150, 30, { fill: '#0c0c0e', stroke: c.edge, lw: 6, sa: 0.5 });
    return;
  }
  const oem = kind === 'oem';
  box(g, fx, fy, fw, oem ? 130 : 150, oem ? 65 : 30, {
    fill: oem ? '#131518' : c.shade,
    stroke: c.edge,
    lw: 6,
    sa: 0.5,
  });
  g.rect(fx + 30, fy, fw - 60, 5).fill({ color: '#ffffff', alpha: 0.08 });
}

/** The feet (rubber pads on the small cases, wider blocks on the full tower, which also throws a little light on the desk). */
export function feet(a: kitTypes.Art): void {
  const { g, c, kind } = a,
    c0 = layout.CASE,
    fw = FOOT_W[kind];
  if (kind === 'show') {
    // one flat plinth, inset from the sides and the front and back
    box(g, c0.x + 250, c0.y + c0.h - 40, c0.w - 500, 150, 30, { fill: '#4e5360', stroke: c.edge, lw: 6, sa: 0.5 });
    g.rect(c0.x + 300, c0.y + c0.h - 34, c0.w - 600, 5).fill({ color: '#ffffff', alpha: 0.1 });
    return;
  }
  for (const fx of [c0.x + 300, c0.x + c0.w - 300 - fw]) {
    foot(a, fx);
    if (a.st.rgb) {
      g.rect(fx + 20, c0.y + c0.h + 100, fw - 40, 8).fill({ color: a.acc, alpha: 0.55 });
    }
  }
}

/** The soft shadow, then the body: brushed metal lit from the top left, with a bevelled rim and a soft light band down the side. */
export function body({ g, c, kind, st, acc }: kitTypes.Art): void {
  const c0 = layout.CASE,
    radius = st.rad;
  const bc = decor.isCut(decor.CASE_CUTS[kind]) ? decor.CASE_CUTS[kind] : undefined; // (no kind has cut corners now: the body stays a box with its radius)
  decor.outline(g, { x: c0.x + 24, y: c0.y + 40, w: c0.w, h: c0.h, radius }, bc).fill({ color: '#000000', alpha: 0.4 });
  box(g, c0.x + 60, c0.y + c0.h + 40, c0.w - 80, 120, 60, { fill: '#000000', fa: 0.22 });
  if (bc) {
    for (const grow of [90, 45]) {
      const r = { x: c0.x - grow, y: c0.y - grow, w: c0.w + 2 * grow, h: c0.h + 2 * grow, radius: radius + grow };
      decor.outline(g, r, decor.growCuts(bc, grow)).fill({ color: acc, alpha: 0.05 });
    } // its light spills onto the wall
  }

  decor
    .outline(g, { x: c0.x, y: c0.y, w: c0.w, h: c0.h, radius }, bc)
    .fill(lgrad(c.hi, c.lo, { to: [0.25, 1] }))
    .stroke({ width: 12, color: c.edge, alpha: 0.9, join: 'miter' });
  const inner = { x: c0.x + 14, y: c0.y + 14, w: c0.w - 28, h: c0.h - 28, radius: radius - 10 };
  decor.outline(g, inner, bc && decor.growCuts(bc, -8)).fill(lgrad('#ffffff12', '#ffffff00', { to: [1, 0.2] }));
  if (st.brushed) {
    const area = { x: c0.x + 40, y: c0.y + 40, w: c0.w - 80, h: c0.h - 80 };
    brush(g, area, { cuts: bc && decor.growCuts(bc, -26) });
  }
  const rim = { x: c0.x + 16, y: c0.y + 16, w: c0.w - 32, h: c0.h - 32, radius: radius - 10 };
  bevel(g, rim, BEVEL[kind] ?? 1);
}

/** The recessed plate of the top panel with an accent hairline. */
function topPlate({ g, c, kind, acc }: kitTypes.Art): void {
  const p = layout.CASE_PANEL;
  const pi = decor.isCut(decor.CASE_CUTS[kind]) ? 410 : 36; // the chamfered corners cut into the panel's ends
  if (kind === 'matte') {
    return;
  }
  g.roundRect(p.x + pi, p.y + 36, p.w - 2 * pi, p.h - 52, 40)
    .fill(lgrad(c.mid, c.lo))
    .stroke({ width: 6, color: c.edge, alpha: 0.6 });
  g.rect(p.x + pi + 34, p.y + 44, p.w - 2 * pi - 68, 10).fill({ color: '#000000', alpha: 0.3 });
  if (kind !== 'oem') {
    g.rect(p.x + pi + 54, p.y + p.h - 34, p.w - 2 * pi - 108, 5).fill({ color: acc, alpha: 0.5 });
  }
}

function topVents({ g, c, kind }: kitTypes.Art): void {
  const p = layout.CASE_PANEL;
  const nv = CASE_LOOK[layout.LAYOUT_CASE]?.vents ?? 16;
  if (kind === 'gamer') {
    decor.slots(g, { x: -2250, y: p.y + 110, w: nv * 78, h: 200 }, { n: nv, lean: 70 });
    g.fill({ color: c.cut });
  } else if (kind !== 'show') {
    for (let k = 0; k < nv; k++) {
      box(g, -2250 + k * 78, p.y + 120, 30, 190, 15, { fill: c.cut });
    } // (the showcase's top is one plain rail, its fans behind the filter)
  }
}

/** An angled mesh cap in the top front corner. */
function meshCap({ g, c }: kitTypes.Art): void {
  const c0 = layout.CASE,
    cx = c0.x + c0.w - 20,
    cw = 380;
  g.poly([cx - cw, c0.y + 20, cx, c0.y + 20, cx, c0.y + 20 + cw * 0.8])
    .fill(lgrad('#1c212c', '#07090d'))
    .stroke({ width: 5, color: c.edge, alpha: 0.6 });
  for (let k = 1; k < 5; k++) {
    const x0 = cx - cw + k * 70;
    g.moveTo(x0, c0.y + 20).lineTo(cx, c0.y + 20 + 0.8 * (cx - x0));
  }
  g.stroke({ width: 14, color: '#000000', alpha: 0.7 });
}

/** The light window for the status LEDs and its words. */
function ledWindow({ root, g, c, kind }: kitTypes.Art): void {
  const p = layout.CASE_PANEL,
    leds = layout.CASE_LEDS,
    dim = dimInk(kind);
  box(g, leds.disk - 120, p.y + 70, leds.err - leds.disk + 240, 250, 40, {
    fill: c.cut,
    stroke: c.edge,
    lw: 5,
    sa: 0.5,
  });
  for (const [t, x] of [
    ['DISK', leds.disk],
    ['ON', leds.on],
    ['OFF', leds.off],
    ['ERR', leds.err],
  ] as const) {
    root.addChild(label(t, x, p.y + 340, 34, dim, { anchor: [0.5, 0.5], a: 0.9 }));
  }
}

/** The top panel: the plate, the vents, the gaming case's mesh cap and the LED window. */
export function topPanel(a: kitTypes.Art): void {
  topPlate(a);
  topVents(a);
  if (a.kind === 'gamer') {
    meshCap(a);
  }
  ledWindow(a);
}
