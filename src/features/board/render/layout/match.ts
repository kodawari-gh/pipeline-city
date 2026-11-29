// Length matching: the lanes of a bus group must arrive together, so the shorter lanes of a bundle carry a serpentine, the way a real board does.
// A bundle that turns is shorter on the inside of the turn by (n - 1) * pitch * 2 * tan(turn / 2) whatever the corner looks like, so no routing
// avoids it. `serpentine` adds the missing length: the bundle opens out toward the side of its shortest lane (a 45 degree flare, which already
// gives that lane some length back), every lane then runs a row of small square-toothed bumps as long as it needs (the shortest lane the most),
// and the bundle closes again. The teeth all lean the same way, into the room the flare opened, so no two lanes ever touch. Pure geometry.
import { must } from '@/core/render/must';
import * as st from './stretch';

export type Pt = [number, number];

export interface SerpOpts {
  /** Bundle pitch of the lanes, the stroke width and the clear gap kept between lanes. */
  pitch: number;
  w: number;
  gap?: number;
  /** Lane pitch in the flared stretch (default `pitch` + 12): a lane's teeth are as high as the room this leaves, `flare - w - gap`. */
  flare?: number;
  /** Bevel of a tooth's corners, the flat on top of a tooth and the flat between two teeth, the straight lead kept at both ends of the stretch used. */
  bevel?: number;
  flat?: number;
  space?: number;
  margin?: number;
  /** Lanes within this much of the longest are left alone. */
  tol?: number;
  /** Use only a stretch along this axis ('h' runs along x). */
  axis?: 'h' | 'v';
  /** Open out toward the low or the high side (smaller or larger y for a run along x, x for a run along y); by default toward the shortest lane. */
  side?: 'low' | 'high';
}

export const lengthOf = (pts: Pt[]): number => {
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = must(pts[i - 1], 'point'),
      b = must(pts[i], 'point');
    total += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  return total;
};

/** A tooth of height A and bevel b adds 2A - b(8 - 4 sqrt 2) to a lane's length (it is a tooth only for A >= 2b + 2; a smaller one is a plain 45 degree notch). */
export const BEV = 8 - 4 * Math.SQRT2;

/** The tooth that adds exactly `e` to a lane: its height and bevel. */
export function toothFor(e: number, b0: number, Amax: number): { A: number; b: number } {
  let b = b0,
    A = (e + b * BEV) / 2;
  // (a taller tooth than the room allows: the corners shrink instead)
  if (A > Amax) {
    A = Amax;
    b = (2 * A - e) / BEV;
  }
  if (A >= 2 * b + 2 && b >= 1.5) {
    return { A, b };
  }
  // a notch: A = 2b, extra = 2A - b * BEV = A * (2 - BEV / 2)
  const An = e / (2 - BEV / 2);
  return { A: An, b: An / 2 };
}

/** One tooth: at distance `a` along a run, its base at height `d`, bevel `b`, `h` tall, `flat` across its top. */
export interface Tooth {
  a: number;
  d: number;
  b: number;
  h: number;
  flat: number;
}

/** The points of one tooth: `P` maps a distance along the run and a height over it to the board. */
export const toothPts = (P: (t: number, q: number) => Pt, { a, d, b, h, flat }: Tooth): Pt[] => [
  P(a, d),
  P(a + b, d + b),
  P(a + b, d + h - b),
  P(a + 2 * b, d + h),
  P(a + 2 * b + flat, d + h),
  P(a + 3 * b + flat, d + h - b),
  P(a + 3 * b + flat, d + b),
  P(a + 4 * b + flat, d),
];

/** `SerpOpts` with every default filled in. */
type SerpCfg = SerpOpts & Required<Pick<SerpOpts, 'tol' | 'gap' | 'bevel' | 'margin' | 'flat' | 'space' | 'flare'>>;

const serpCfg = (o: SerpOpts): SerpCfg => ({
  ...o,
  tol: o.tol ?? 0.4,
  gap: o.gap ?? 8,
  bevel: o.bevel ?? 5,
  margin: o.margin ?? 40,
  flat: o.flat ?? 6,
  space: o.space ?? 6,
  flare: o.flare ?? o.pitch + 12,
});

/** How the bundle opens out: the side it opens to (-1 low, 1 high) and how far each lane moves. */
interface Flare {
  sgn: 1 | -1;
  delta: number[];
}

/** The bundle opens out toward the side of its shortest lane; the lane on the far side keeps its place. */
function flareOf(picks: st.Seg[], lens: number[], o: SerpCfg): Flare {
  const order = picks.map((s, i) => ({ i, c: s.c })).toSorted((a, b) => a.c - b.c),
    [head] = order,
    tail = order.at(-1),
    first = must(head, 'first lane'),
    last = must(tail, 'last lane');
  const toLow = o.side ? o.side === 'low' : must(lens[first.i], 'lane length') <= must(lens[last.i], 'lane length');
  const far = toLow ? last.c : first.c;
  const k = o.flare / o.pitch - 1;
  return { sgn: toLow ? -1 : 1, delta: picks.map((s) => Math.abs(s.c - far) * k) };
}

/** The teeth one lane carries: `m` of them, `A` high with bevel `b`. */
interface TeethPlan {
  m: number;
  A: number;
  b: number;
}

/** Each lane's shortfall once the flare has given some length back, and the teeth that make it up. */
function teethPlan(lens: number[], delta: number[], o: SerpCfg): (TeethPlan | null)[] {
  const Amax = o.flare - (o.w + o.gap);
  const flared = lens.map((l, i) => l + 2 * must(delta[i], 'lane flare') * (Math.SQRT2 - 1));
  const top = Math.max(...flared);
  const maxExtra = 2 * Amax - 1.5 * BEV;
  return flared.map((l) => {
    const E = top - l;
    if (E < o.tol) {
      return null;
    }
    const m = Math.max(1, Math.ceil(E / maxExtra - 1e-9));
    const { A, b } = toothFor(E / m, o.bevel, Amax);
    return { m, A, b };
  });
}

/** The distance along a run that one tooth and the flat after it take. */
const toothPitch = (b: number, o: SerpCfg) => 4 * b + o.flat + o.space;

/** The points that replace one lane's stretch: the flare out, the teeth (centred on the stretch) and the flare back. */
function flaredRun(stretch: st.Stretch, i: number, { flare, plan, o }: SerpPlan): Pt[] {
  const { lo, hi, axis, dir } = stretch,
    { c } = must(stretch.picks[i], 'lane pick'),
    d = must(flare.delta[i], 'lane flare'),
    p = plan[i];
  const base = dir > 0 ? lo : hi,
    A = (t: number) => base + dir * t;
  const P = (t: number, q: number): Pt => (axis === 'h' ? [A(t), c + flare.sgn * q] : [c + flare.sgn * q, A(t)]);
  const t0 = o.margin,
    t1 = hi - lo - o.margin;
  const out: Pt[] = [];
  if (d > 1e-6) {
    out.push(P(t0, 0), P(t0 + d, d));
  }
  if (p) {
    const pt = toothPitch(p.b, o),
      from = (t0 + t1) / 2 - (p.m * pt - o.space) / 2;
    for (let j = 0; j < p.m; j++) {
      out.push(...toothPts(P, { a: from + j * pt, d, b: p.b, h: p.A, flat: o.flat }));
    }
  }
  if (d > 1e-6) {
    out.push(P(t1 - d, d), P(t1, 0));
  }
  return out;
}

interface SerpPlan {
  flare: Flare;
  plan: (TeethPlan | null)[];
  o: SerpCfg;
}

/**
 * Make every lane of the bundle as long as the longest. `lines` are the lanes (first end to last), parallel over a straight stretch.
 * Returns the lanes unchanged when they already match, or when no stretch is long enough (a test then flags the skew).
 */
export function serpentine(lines: Pt[][], opts: SerpOpts): Pt[][] {
  const o = serpCfg(opts),
    lens = lines.map((pts) => lengthOf(pts));
  if (lines.length < 2 || Math.max(...lens) - Math.min(...lens) < o.tol) {
    return lines;
  }
  const stretch = st.commonStretch(
    lines.map((pts) => st.segsOf(pts)),
    o,
  );
  if (!stretch) {
    return lines;
  }
  const flare = flareOf(stretch.picks, lens, o),
    plan = teethPlan(lens, flare.delta, o);
  const need = Math.max(0, ...plan.map((p) => (p ? p.m * toothPitch(p.b, o) - o.space : 0)));
  const room = stretch.hi - stretch.lo - 2 * o.margin - 2 * Math.max(...flare.delta);
  if (need > room) {
    return lines;
  }
  return lines.map((pts, i) => {
    const mid = flaredRun(stretch, i, { flare, plan, o });
    if (mid.length === 0) {
      return pts;
    }
    const { j } = must(stretch.picks[i], 'lane pick');
    const out = [...pts.slice(0, j + 1), ...mid, ...pts.slice(j + 1)];
    return out.filter((q, k) => {
      if (k === 0) {
        return true;
      }
      const prev = must(out[k - 1], 'point');
      return Math.hypot(q[0] - prev[0], q[1] - prev[1]) > 1e-6;
    });
  });
}

/** The height of a skew-tuning bump and half its length along the strand. */
const BUMP_H = 6,
  BUMP_HALF = 18;

/**
 * A skew-tuning bump in one strand of a differential pair: where the strand runs straight at arc length `s` it steps `BUMP_H` out (away from its partner, to
 * the `side` of its travel) on 45 degree legs, runs `2 * (BUMP_HALF - BUMP_H)` and steps back. Returns the strand unchanged when no straight stretch is long enough.
 */
export function tuneBump(pts: Pt[], s: number, side: 1 | -1): Pt[] {
  const h = BUMP_H,
    half = BUMP_HALF;
  let c = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = must(pts[i - 1], 'point'),
      b = must(pts[i], 'point'),
      l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (s - half >= c + 4 && s + half <= c + l - 4) {
      const ux = (b[0] - a[0]) / l,
        uy = (b[1] - a[1]) / l,
        nx = -uy * side,
        ny = ux * side,
        from = c,
        at = (t: number, o: number): Pt => [a[0] + ux * (t - from) + nx * o, a[1] + uy * (t - from) + ny * o];
      return [
        ...pts.slice(0, i),
        at(s - half, 0),
        at(s - half + h, h),
        at(s + half - h, h),
        at(s + half, 0),
        ...pts.slice(i),
      ];
    }
    c += l;
  }
  return pts;
}
