/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
// The exterior's lower part: the PSU compartment with its intake and the maker's badge, and the front rim's vent column.
import { box, lgrad, mix } from '@/core/render/ink';
import { acInlet } from '@/features/board/render/layout/ports';
import { IO_X } from '@/features/board/render/layout/boardlayout';
import * as layout from '@/features/board/render/layout/layout';
import * as decor from './casedecor';
import { bevel, brush } from './exteriorkit';
import type * as kitTypes from './exteriorkit';

/**
 * The maker's mark, as small as on a real case and different on each: a plain label on the OEM tower, a debossed logo on the matte case,
 * a lit plate with an RGB outline on the gaming case. The showcase's mark is debossed like the matte case's.
 */
function badge({ root, g, c, kind }: kitTypes.Art, r: layout.Rect) {
  // the case maker's lockup (`brands/hako.ts`), as the 3D case has it: a label, a debossed plate, a debossed print
  const right = r.x + r.w,
    cy = r.y + r.h / 2;
  if (kind === 'oem') {
    const w = 700,
      x = right - w,
      h = 300;
    g.roundRect(x, cy - h / 2, w, h, 16)
      .fill(mix(c.hi, c.lo, 0.45))
      .stroke({ width: 5, color: c.edge, alpha: 0.7 });
    decor.brandLockup(root, 'hako', { x: x + w / 2, y: cy, h: 110, ink: '#959aa3' });
  } else if (kind === 'gamer') {
    // a dark plate, the lockup debossed into it
    const w = 1100,
      x = right - w,
      h = 380,
      y = cy - h / 2;
    g.roundRect(x, y, w, h, 28).fill(lgrad('#171b25', '#07090d')).stroke({ width: 6, color: c.edge, alpha: 0.6 });
    for (const [dy, ink] of [
      [8, '#2a2f3a'],
      [0, '#000000'],
    ] as const) {
      decor.brandLockup(root, 'hako', { x: x + w / 2, y: y + h / 2 + dy, h: 190, ink, a: 1 });
    }
  } else {
    // matte and showcase: debossed, a dark print over a paler lip
    for (const [dy, ink] of [
      [8, '#2a2d32'],
      [0, '#050608'],
    ] as const) {
      decor.brandLockup(root, 'hako', { x: right - 120 - 520, y: cy + dy, h: 200, ink, a: 1 });
    }
  }
}

/** The brushed panel of the PSU compartment (the drive cage is inside, behind the glass). */
function psuPanel({ g, c, kind, st }: kitTypes.Art): void {
  const gl = layout.CASE_GLASS,
    ci = layout.CASE_IN,
    lowY = gl.y + gl.h,
    lowH = ci.y + ci.h - lowY;
  const lowFill = kind === 'gamer' ? lgrad('#232936', '#0a0c11') : lgrad(c.mid, c.lo);
  if (kind !== 'matte') {
    g.roundRect(ci.x, lowY, ci.w, lowH, 36).fill(lowFill).stroke({ width: 6, color: c.edge, alpha: 0.5 });
  }
  const area = { x: ci.x + 10, y: lowY + 10, w: ci.w - 20, h: lowH - 20 };
  if (st.brushed) {
    brush(g, area, { step: 40 });
  }
  if (kind !== 'matte') {
    bevel(g, { ...area, radius: 30 }, 0.7); // the matte side is one sheet: no seam under the window
  }
}

/** The perforated intake of the PSU compartment. Returns its rectangle. */
function intake({ g, c, kind }: kitTypes.Art): layout.Rect {
  const mesh = { x: layout.PSU.x + 120, y: layout.PSU.y + 60, w: 3300, h: layout.PSU.h - 120 };
  const oem = kind === 'oem';
  const slit = oem ? mix(c.lo, '#000000', 0.5) : c.glassTop; // the dark of the vent holes
  box(g, mesh.x, mesh.y, mesh.w, mesh.h, 40, {
    fill: oem ? mix(c.lo, '#000000', 0.25) : c.cut,
    stroke: c.edge,
    lw: 5,
    sa: 0.6,
  });
  if (kind === 'show') {
    decor.hexes(g, { x: mesh.x + 40, y: mesh.y + 40, w: mesh.w - 80, h: mesh.h - 80 }, { s: 46, gap: 10 });
  } else {
    decor.holes(g, { x: mesh.x + 30, y: mesh.y + 30, w: mesh.w - 60, h: mesh.h - 60 }, { pitch: 64, rad: 13 });
  }
  g.fill({ color: slit, alpha: 1 });
  g.rect(mesh.x + 20, mesh.y + 20, mesh.w - 40, 4).fill({ color: '#ffffff', alpha: 0.04 });
  return mesh;
}

/** PSU compartment: the panel, the intake, the mains inlet and the badge. */
export function psuBay(a: kitTypes.Art): void {
  psuPanel(a);
  const mesh = intake(a);
  // the mains inlet in the rear wall at the PSU's end (the cord is drawn by the room)
  acInlet(a.g, a.T, { at: layout.PC_POWER, wallX: IO_X, wallW: layout.WALL_T });
  // the badge beside the intake: a plate of the body's metal with the name pressed into it (a lit edge above each letter's shadow)
  const ci = layout.CASE_IN,
    bx = mesh.x + mesh.w + 260;
  badge(a, { x: bx, y: layout.PSU.y + 60, w: ci.x + ci.w - 300 - bx, h: layout.PSU.h - 120 });
}

/** Front rim: a slim vertical vent column east of the glass, around the accent strip `strip`. */
export function frontRim({ g, c }: kitTypes.Art, strip: { x: number; y0: number; y1: number; w: number }): void {
  for (let k = 0; k < Math.floor((strip.y1 - strip.y0 - 260) / 215) + 1; k++) {
    box(g, strip.x + 62, strip.y0 + 260 + k * 215, 16, 120, 8, { fill: c.cut, fa: 0.8 });
  }
  box(g, strip.x - 6, strip.y0 - 6, strip.w + 12, strip.y1 - strip.y0 + 12, 12, {
    fill: c.cut,
    stroke: c.edge,
    lw: 3,
    sa: 0.5,
  });
}
