/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
// The exterior's glass side: the bezel and window (a hole in the body), or the solid side of the OEM tower.
import { Graphics } from 'pixi.js';
import { lgrad, mix } from '@/core/render/ink';
import * as layout from '@/features/board/render/layout/layout';
import * as decor from './casedecor';
import { bevel } from './exteriorkit';
import type * as kitTypes from './exteriorkit';

/** Where the window is, and the corner cuts of its outline (when the kind has any). */
interface Win {
  r: layout.Rect;
  radius: number;
  cuts: decor.Cuts | undefined;
}

const grown = ({ r, radius }: Win, d: number, extra: number): decor.RoundRect => ({
  x: r.x - d,
  y: r.y - d,
  w: r.w + 2 * d,
  h: r.h + 2 * d,
  radius: radius + extra,
});

function shifted(cuts: decor.Cuts | undefined, d: number): decor.Cuts | undefined {
  if (!cuts) {
    return undefined;
  }
  const [tl, tr, br, bl] = cuts,
    move = (v: number) => (v ? v + d : 0);
  return [move(tl), move(tr), move(br), move(bl)];
}

/** The solid side of the OEM tower: a pressed panel with a square perforated vent patch, screws in its corners and the seam to the PSU bay. */
function solidSide({ g, c }: kitTypes.Art, r: layout.Rect, win: layout.Rect) {
  g.roundRect(r.x + 50, r.y + 40, r.w - 100, r.h - 80, 20)
    .fill(lgrad(mix(c.hi, c.lo, 0.25), mix(c.hi, c.lo, 0.6)))
    .stroke({ width: 8, color: c.edge, alpha: 0.5 });
  g.roundRect(r.x + 62, r.y + 52, r.w - 124, r.h - 104, 14).stroke({ width: 5, color: '#ffffff', alpha: 0.08 });
  const v = { x: win.x + 700, y: r.y + r.h / 2 - 760, w: 1500, h: 1500 };
  g.roundRect(v.x - 24, v.y - 24, v.w + 48, v.h + 48, 50).fill({ color: '#000000', alpha: 0.18 });
  g.roundRect(v.x, v.y, v.w, v.h, 40)
    .fill(mix(c.lo, '#000000', 0.2))
    .stroke({ width: 6, color: c.edge, alpha: 0.7 });
  decor.holes(g, { x: v.x + 30, y: v.y + 30, w: v.w - 60, h: v.h - 60 }, { pitch: 52, rad: 12 });
  g.fill({ color: mix(c.lo, '#000000', 0.5) });
  for (const [x, y] of [
    [r.x + 110, r.y + 100],
    [r.x + r.w - 110, r.y + 100],
    [r.x + 110, r.y + r.h - 100],
    [r.x + r.w - 110, r.y + r.h - 100],
  ] as const) {
    decor.screw(g, { x, y, r: 30 }, { tone: mix(c.hi, c.lo, 0.3), edge: c.edge });
  }
}

/** The showcase's bezel is a dark gasket (no trim); the gaming one is blue-black, the others plain steel. */
function bezelFill({ kind, c }: kitTypes.Art) {
  if (kind === 'show') {
    return lgrad('#15171c', '#030304');
  }
  return kind === 'gamer' ? lgrad('#222834', '#07090d') : lgrad(c.mid, c.lo);
}

/** The bezel (the tier's trim colour where it has one) and the dark gasket round the window. */
function bezel(a: kitTypes.Art, win: Win): void {
  const { g, c, kind } = a,
    bz = kind === 'matte' ? 22 : 30;
  if (kind !== 'matte') {
    const bcuts = shifted(win.cuts, bz * 0.6);
    decor
      .outline(g, grown(win, bz, 26), bcuts)
      .fill(bezelFill(a))
      .stroke({ width: 6, color: c.edge, alpha: 0.6 });
    bevel(g, { ...grown(win, bz - 4, 0), radius: 20 }, 0.8);
  }
  decor.outline(g, grown(win, 16, 12), shifted(win.cuts, 10)).fill(c.shade);
}

/** The window itself: a hole in the body with a thin smoked pane over it, so the real interior shows through at every zoom. */
function pane({ root, c, kind }: kitTypes.Art, win: Win): void {
  const hole = new Graphics();
  hole.blendMode = 'erase';
  decor.outline(hole, grown(win, 0, 0), win.cuts).fill('#000000');
  const glass = new Graphics();
  root.addChild(hole, glass);
  decor.outline(glass, grown(win, 0, 0), win.cuts).fill(lgrad(c.glassTop, c.glassBot));
  glass.alpha = kind === 'matte' ? 0.55 : 0.4;
}

/** The faint reflections and rim on the glass, and the light under it on the gaming case. */
function sheen({ root, kind, acc }: kitTypes.Art, win: Win): void {
  const top = new Graphics();
  root.addChild(top);
  const { r } = win;
  const refl = (x0: number, w: number, a: number) =>
    top
      .poly([
        r.x + x0,
        r.y + 8,
        r.x + x0 + w,
        r.y + 8,
        r.x + x0 + w - 1500,
        r.y + r.h - 8,
        r.x + x0 - 1500,
        r.y + r.h - 8,
      ])
      .fill({ color: '#ffffff', alpha: a });
  const ra = 0.05;
  refl(3200, 700, ra);
  refl(4200, 150, ra * 0.8);
  refl(7500, 500, ra * 0.7);
  decor.outline(top, grown(win, -14, -10), shifted(win.cuts, -10)).stroke({ width: 5, color: '#ffffff', alpha: 0.1 });
  // the light under the glass: multi-zone RGB on the gaming case, one colour on the showcase, nothing on the plain cases
  if (kind === 'gamer') {
    // one violet strip under the glass (the same length as the old six-colour bar)
    const ly = r.y + r.h - 40,
      lx0 = r.x + 140,
      lw = r.w - 280;
    top.roundRect(lx0, ly - 30, lw, 60, 30).fill({ color: acc, alpha: 0.12 });
    top.roundRect(lx0, ly, lw, 10, 5).fill(acc);
  }
}

/**
 * The glass side. The window differs by case: none on the OEM tower (a solid side with a vent patch), the upper part on the matte case,
 * a cut corner on the gaming case, a full height smoked pane in a thin dark gasket on the showcase.
 */
export function glassSide(a: kitTypes.Art): void {
  const { kind } = a,
    gl = layout.CASE_GLASS,
    ci = layout.CASE_IN;
  const r = decor.caseWindow(kind);
  if (kind === 'oem') {
    solidSide(a, { x: ci.x, y: gl.y, w: ci.w, h: gl.h }, r);
    return;
  }
  const win: Win = {
    r,
    radius: kind === 'show' ? 24 : 50,
    cuts: decor.isCut(decor.WINDOW_CUTS[kind]) ? decor.WINDOW_CUTS[kind] : undefined,
  };
  bezel(a, win);
  pane(a, win);
  sheen(a, win);
}
