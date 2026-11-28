// The hoodie's sizes and the way a piece of it is cut and laid on the chair (`hoodiecloth.ts`).
import type * as patternTypes from '@/core/render/three/cloth/pattern';
import { BY, BZ, CL, SL } from './hoodiechair';

// ---- the pattern (a men's M): body 560 wide and 700 long, the armpit 440 up; sleeves 615 long; the hood 365 high ----
export const HW = 280;
export const PIT = 440;
export const TOP = 700;
export const SHO: patternTypes.P2 = [235, 676];
export const NK = 92;
export const BAND = 62;
export const CUFF = 100;
export const BIC = 205;
export const UA = 520;
export const CAP = 615;
export const CUFF_H = 70;
/**
 * The pieces start near their seams, so sewing is a short pull. Each is placed in the garment's own frame (x across, y up the body from the
 * hem, z out of its back): the body a flat tube (its faces `R` off its middle) closed along the shoulders, the sleeves along its sides with
 * their caps laid on the armholes, the hood's halves rising off the neckline and leaning together. `lay` sets that frame face up over the
 * back's top bar, `FOLD` up the body on the bar and the neck toward the seat; let down, the body hangs behind the back and the hood and
 * the chest over its front. A larger `FOLD` moves more of the body to the back.
 */
export const R = 58;
export const F = HW - (Math.PI * R) / 2;
const FOLD = 570;
/** The top bar's top in the chair's frame (453 up the back's middle), and the height of the tube's middle as it starts (40 mm over the bar). */
const BAR_Y = BY + 453 * CL,
  BAR_Z = BZ + 453 * SL,
  LIFT = BAR_Y + 40 + R;
/** The garment's frame in the chair's: z out of its back runs down (face up), up the body runs toward the seat (-z), x turns (a rotation). */
const lay = ([x, y, z]: patternTypes.P3): patternTypes.P3 => [-x, LIFT - z, BAR_Z - (y - FOLD)];
/** A piece with its place in the garment's frame (`place` is that, laid). */
export type Cut = patternTypes.Piece & { local: (x: number, y: number) => patternTypes.P3 };
export const cut = (p: Omit<patternTypes.Piece, 'place'>, local: Cut['local']): Cut => ({
  ...p,
  local,
  place: (x, y) => lay(local(x, y)),
});
export const smooth = (t: number): number => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};
/** The points of `p`'s edge `name`. */
export function edgeOf(p: patternTypes.Piece, name: string): patternTypes.Piece['edges'][number]['pts'] {
  const edge = p.edges.find((e) => e.name === name);
  if (!edge) {
    throw new Error(`no edge ${name} on ${p.name}`);
  }
  return edge.pts;
}

/**
 * A rib band up to `h` from the edge: its own material. It is not cut narrower: a band shorter than the cloth sewn to it cannot lie flat
 * nor fold still under hard stretch, so the solver shivers it.
 */
export const rib = (h: number): { material: (x: number, y: number) => number } => ({
  material: (_x, y) => (y < h ? 1 : 0),
});
