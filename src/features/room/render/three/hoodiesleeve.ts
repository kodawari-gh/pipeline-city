// The hoodie's sleeves and the caps that sew them onto the armholes (`hoodiecloth.ts`).
import type * as patternTypes from '@/core/render/three/cloth/pattern';
import { curve3, pointAt, polyLength } from '@/core/render/three/cloth/polyline';
import { BIC, CAP, CUFF, CUFF_H, TOP, UA, cut, edgeOf, rib, smooth } from './hoodiecut';
import type * as cutTypes from './hoodiecut';

/** The front and the back of the body. */
export interface Bodies {
  front: cutTypes.Cut;
  back: cutTypes.Cut;
}

/** The sleeve cap's front half, underarm to top (its back half is its mirror); as long as the armhole, so the seam sews flat. */
const CAP_F = curve3(
    [BIC, UA],
    [
      [BIC * 0.8, UA + 80],
      [BIC * 0.53, CAP],
    ],
    [0, CAP],
  ),
  CAP_LEN = polyLength(CAP_F);
/** On the cap at `ax` off the sleeve's middle: its height, and how far along it from the underarm (0) to the top (1). */
function capAt(ax: number): { y: number; u: number } {
  let run = 0;
  for (const [i, b] of CAP_F.entries()) {
    const a = CAP_F[i - 1];
    if (!a) {
      continue;
    }
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (ax >= b[0] || i === CAP_F.length - 1) {
      const t = a[0] > b[0] ? Math.min(1, Math.max(0, (a[0] - ax) / (a[0] - b[0]))) : 0;
      return { y: a[1] + (b[1] - a[1]) * t, u: (run + l * t) / CAP_LEN };
    }
    run += l;
  }
  return { y: CAP, u: 1 };
}
/** The armhole of `p` on side `sx`, `u` of the way from the armpit to the shoulder. */
const armhole = (p: cutTypes.Cut, sx: number, u: number): patternTypes.P3 => {
  const [x, y] = pointAt(edgeOf(p, sx > 0 ? 'armR' : 'armL'), sx > 0 ? u : 1 - u);
  return p.local(x, y);
};

type V = [number, number, number];
/** A point made of its three coordinates. */
const point = (at: (k: 0 | 1 | 2) => number): patternTypes.P3 => [at(0), at(1), at(2)];
const less = (a: V, u: V): V => {
  const d = a[0] * u[0] + a[1] * u[1] + a[2] * u[2];
  return [a[0] - d * u[0], a[1] - d * u[1], a[2] - d * u[2]];
};
const norm = (a: V): V => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** A tube round an arm down the body's side `sx`. */
function armTube(sx: -1 | 1): (x: number, y: number) => patternTypes.P3 {
  const top: patternTypes.P3 = [sx * 312, TOP - 22, 0],
    foot: patternTypes.P3 = [sx * 330, TOP - 22 - CAP, 15];
  const u = norm([top[0] - foot[0], top[1] - foot[1], top[2] - foot[2]]);
  const out = norm(less([sx, 0, 0], u)),
    fwd = norm(less(less([0, 0, -1], u), out));
  return (x, y) => {
    const hw = y < UA ? CUFF + ((BIC - CUFF) * y) / UA : BIC,
      r = hw / Math.PI,
      f = Math.PI * Math.max(-1, Math.min(1, x / hw)),
      t = Math.min(y, CAP) / CAP;
    const c = Math.cos(f) * r,
      s = Math.sin(f) * r;
    return point((k) => foot[k] + (top[k] - foot[k]) * t + out[k] * c + fwd[k] * s);
  };
}

const sleeveEdges = (): patternTypes.Piece['edges'] => [
  {
    name: 'cuff',
    pts: [
      [-CUFF, 0],
      [CUFF, 0],
    ],
  },
  {
    name: 'seamR',
    pts: [
      [CUFF, 0],
      [BIC, UA],
    ],
  },
  { name: 'capF', pts: CAP_F },
  { name: 'capB', pts: CAP_F.map(([x, y]): patternTypes.P2 => [-x, y]).toReversed() },
  {
    name: 'seamL',
    pts: [
      [-BIC, UA],
      [-CUFF, 0],
    ],
  },
];

/**
 * A sleeve (`sx` its side): a tube round an arm down the body's side, its top bent over the last 260 mm onto the armhole of the front (the
 * cap's front half `capF`, x > 0) and the back.
 */
export function sleeve(name: string, sx: -1 | 1, { front, back }: Bodies): cutTypes.Cut {
  const tube = armTube(sx);
  return cut({ name, edges: sleeveEdges(), ...rib(CUFF_H) }, (x, y) => {
    const cap = capAt(Math.abs(x)),
      w = smooth((y - cap.y + 260) / 260),
      at = tube(x, y);
    if (w === 0) {
      return at;
    }
    const seam = tube(x, cap.y),
      to = armhole(x >= 0 ? front : back, sx, cap.u);
    return point((k) => at[k] + w * (to[k] - seam[k]));
  });
}
