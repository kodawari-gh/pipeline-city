// The look of each case tier from outside (colours, roundness) and the two metal effects the exterior's parts share.
import type { Container, Graphics } from 'pixi.js';
import { mix } from '@/core/render/ink';
import * as layout from '@/features/board/render/layout/layout';
import * as decor from './casedecor';
import type { Theme } from '@/core/render/theme';

const STEEL = {
  hi: '#3b4663',
  mid: '#29324b',
  lo: '#181e30',
  edge: '#51608a',
  shade: '#070a12',
  glassTop: '#0f172a',
  glassBot: '#05080f',
  cut: '#05070c',
};

export type Tones = typeof STEEL;

/** The shared steel tones, before a tier's colour. */
export function exteriorTones(_T: Theme): Tones {
  return { ...STEEL };
}

/**
 * How each case tier looks from outside, beyond its size: the colour of its body, its trim, its accent light and how round it is.
 * Mini: a pale aluminium shell, soft corners, amber light. Micro: matte black, cyan. Mid: gunmetal with brass trim, violet.
 * Full: a dark monolith in charcoal, a square box with a small radius, a smoked window and a violet light.
 */
interface CaseStyle {
  mixTo: string;
  k: number;
  accent: (T: Theme) => string;
  rad: number;
  rgb: boolean;
  brushed: boolean;
}
// a gaming case: dark, angular, slanted vents, a cut-corner window, one RGB strip and a lit logo plate
const GAMING: CaseStyle = { mixTo: '#1b2030', k: 0.5, accent: (T) => T.mul, rad: 56, rgb: true, brushed: false };
const STYLES: CaseStyle[] = [
  // a budget OEM tower: charcoal painted steel, square corners, a solid side with one vent patch, no window
  { mixTo: '#2a2d32', k: 0.72, accent: (T) => T.ld, rad: 28, rgb: false, brushed: false },
  // a matte black mid-tower: powder coat, a tinted window over the upper part, one small logo
  { mixTo: '#0b0c10', k: 0.72, accent: (T) => T.mute, rad: 70, rgb: false, brushed: false },
  GAMING,
  // a showcase: a charcoal monolith with brushed sides, a small radius, a smoked window and no light but its front state strip
  { mixTo: '#1d1e22', k: 0.7, accent: (T) => T.mul, rad: 20, rgb: false, brushed: true },
];
export const styleOf = (): CaseStyle & { kind: decor.CaseKind } => ({
  ...(STYLES[layout.LAYOUT_CASE] ?? GAMING),
  kind: decor.CASE_KIND[layout.LAYOUT_CASE] ?? 'gamer',
});

/** The body tones of the current tier: the shared steel tones mixed toward the tier's colour. */
export function bodyTones(T: Theme, st: CaseStyle): Tones {
  const c = exteriorTones(T),
    m = (v: string) => mix(v, st.mixTo, st.k);
  // the painted OEM tower is charcoal to its edges: its own palette, no darkening and no steel grey left in it
  if (st.k >= 0.72 && st.mixTo === '#2a2d32') {
    return { ...c, hi: '#4e5360', mid: '#2a2d32', lo: '#1d1e22', edge: '#131518', shade: '#050608', cut: '#131518' };
  }
  return {
    ...c,
    hi: m(c.hi),
    mid: m(c.mid),
    lo: m(c.lo),
    edge: mix(c.edge, st.mixTo, st.k * 0.6),
    cut: mix(c.cut, '#000000', 0.2),
  };
}

/** What every part of the exterior draws with: the root and its shared graphics, and the tier's colours. */
export interface Art {
  T: Theme;
  root: Container;
  g: Graphics;
  c: Tones;
  kind: decor.CaseKind;
  st: CaseStyle;
  acc: string;
}

/** Fine horizontal hairlines that read as brushed metal. */
export function brush(
  g: Graphics,
  { x, y, w, h }: layout.Rect,
  { step = 34, cuts }: { step?: number; cuts?: decor.Cuts | undefined },
): void {
  const [tl, tr, br, bl] = cuts ?? [0, 0, 0, 0];
  for (let yy = y + step / 2, k = 0; yy < y + h; yy += step, k++) {
    // a cut corner shortens the line where the corner has been cut away
    const x0 = x + Math.max(0, tl - (yy - y), bl - (y + h - yy)),
      x1 = x + w - Math.max(0, tr - (yy - y), br - (y + h - yy));
    if (x1 > x0) {
      g.moveTo(x0, yy)
        .lineTo(x1, yy)
        .stroke({ width: 5, color: k % 2 ? '#ffffff' : '#000000', alpha: 0.028 });
    }
  }
}

/** A bevel round a rounded box: a lit edge on the top and west sides, a shaded one on the bottom and east. */
export function bevel(g: Graphics, { x, y, w, h, radius: r }: decor.RoundRect, a = 1): void {
  g.moveTo(x + r, y)
    .lineTo(x + w - r, y)
    .moveTo(x, y + r)
    .lineTo(x, y + h - r)
    .stroke({ width: 6, color: '#ffffff', alpha: 0.13 * a, cap: 'round' });
  g.moveTo(x + r, y + h)
    .lineTo(x + w - r, y + h)
    .moveTo(x + w, y + r)
    .lineTo(x + w, y + h - r)
    .stroke({ width: 6, color: '#000000', alpha: 0.4 * a, cap: 'round' });
}
