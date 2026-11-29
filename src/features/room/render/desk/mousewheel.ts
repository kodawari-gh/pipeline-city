import { mix } from '@/core/render/ink';
import { MOUSE, shellH } from './mouseshape';
import type * as shapeTypes from './mouseshape';

// The mouse's scroll wheel and the slot it stands in, on the shell that `mouseshape.ts` gives.

/** The scroll wheel: a narrow cylinder whose axis runs across the mouse (along x), square to the centre line and through it, a little behind the front, sunk in a slot of the shell so only its top arc stands out. Its ends, the tread's edges and the slot follow the shell's curve. */
const WHEEL = { u: 0.21, r: (200 * MOUSE.w) / 1250, w: (120 * MOUSE.w) / 1250, out: (120 * MOUSE.w) / 1250 }; // the wireframe's numbers (for a mouse 1250 wide), scaled with the mouse

export interface WheelGeom {
  hw: number;
  e: number;
  cz: (a: number) => number;
  ch: (a: number) => number;
  ex: (x: number) => [number, number];
  aLo: number;
  aHi: number;
  zNear: number;
  zFar: number;
}

/** The wheel; `west`: its west side is the one that faces the vanishing point (the mouse is east of it). */
export function wheelGeom(west: boolean): WheelGeom {
  const { r, w, out } = WHEEL,
    hw = w / 2,
    zm = (WHEEL.u - 0.5) * MOUSE.l,
    th = Math.atan((shellH(0, zm + 20) - shellH(0, zm - 20)) / 40);
  const zc = zm + (r - out) * Math.sin(th),
    hc = shellH(0, zm) - (r - out) * Math.cos(th); // the circle's centre sits under the shell, square to its slope, so the bump is even on both sides
  const e = west ? -hw : hw,
    cz = (a: number): number => zc + r * Math.cos(a),
    ch = (a: number): number => hc + r * Math.sin(a);
  // the part of the circle that stands out of the shell at a distance `x` from the centre line (found by stepping out from the top): the shell falls away toward the sides, so the wheel shows more there
  const ex = (x: number): [number, number] => {
    let lo = Math.PI / 2,
      hi = Math.PI / 2;
    while (lo > -0.6 && ch(lo - 0.02) >= shellH(x, cz(lo - 0.02))) {
      lo -= 0.02;
    }
    while (hi < Math.PI + 0.6 && ch(hi + 0.02) >= shellH(x, cz(hi + 0.02))) {
      hi += 0.02;
    }
    return [lo, hi];
  };
  const [aLo, aHi] = ex(hw);
  return { hw, e, cz, ch, ex, aLo, aHi, zNear: cz(aLo), zFar: cz(aHi) };
}

/**
 * The wheel's polygons: the dark opening in the shell around it, the wall at the end that faces the vanishing point (closed below along the shell),
 * then the tread in strips from the far side to the near one, each cut below along the shell at the centre and at both edges.
 */
export function wheelParts(
  p: shapeTypes.Placer,
  g: WheelGeom,
): { slot: shapeTypes.Pt[]; wall: shapeTypes.Tile; strips: shapeTypes.Tile[] } {
  const { hw, e, cz, ch, ex, aLo, aHi, zNear, zFar } = g,
    sw = hw + 14,
    z0 = zFar - 14,
    z1 = zNear + 14,
    zs = Array.from({ length: 9 }, (_, i) => z0 + (i / 8) * (z1 - z0));
  const dark = '#141a30',
    lite = '#7f8db8';
  const n = 14,
    arc = Array.from({ length: n + 1 }, (_, k) => aHi - (k / n) * (aHi - aLo)),
    xs = [-hw, 0, hw];
  const at = (x: number, a: number): shapeTypes.Pt => {
    const [lo, hi] = ex(Math.abs(x)),
      b = Math.min(hi, Math.max(lo, a));
    return p(x, cz(b), ch(b));
  };
  // (`k` runs from 0 to n - 1, so both ends of the strip are on the arc)
  const strip = (a1: number, k: number): shapeTypes.Tile => {
    const a2 = arc[k + 1] ?? aLo,
      am = (a1 + a2) / 2,
      lit = 0.25 + 0.6 * Math.max(0, Math.sin(am - 0.2)) + (k % 2 === 1 ? 0.12 : -0.05);
    return {
      pts: [...xs.map((x) => at(x, a1)), ...xs.toReversed().map((x) => at(x, a2))],
      col: mix(dark, lite, Math.min(1, lit)),
    };
  };
  const under = Array.from({ length: 7 }, (_, i) => zNear + ((i + 1) / 8) * (zFar - zNear));
  return {
    slot: [...zs.map((z) => p(-sw, z, shellH(sw, z))), ...zs.toReversed().map((z) => p(sw, z, shellH(sw, z)))],
    wall: {
      pts: [...arc.map((a) => p(e, cz(a), ch(a))), ...under.map((z) => p(e, z, shellH(e, z)))],
      col: mix(dark, lite, 0.18),
    },
    strips: arc.slice(0, n).map((a, k) => strip(a, k)),
  };
}
