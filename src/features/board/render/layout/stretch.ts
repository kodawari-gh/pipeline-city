// The straight stretch that the lanes of a bundle have in common: where length matching (`match.ts`) puts its teeth. Pure geometry.
import type { Pt } from './match';

/** One axis-aligned segment of a lane: segment `j` runs from `a` to `b` along `axis`, at `c` across it. */
export interface Seg {
  j: number;
  axis: 'h' | 'v';
  c: number;
  a: number;
  b: number;
  dir: 1 | -1;
}

export function segsOf(pts: Pt[]): Seg[] {
  const out: Seg[] = [];
  let p: Pt | undefined;
  for (const [k, q] of pts.entries()) {
    if (p) {
      const j = k - 1,
        dx = q[0] - p[0],
        dy = q[1] - p[1];
      if (Math.abs(dy) < 1e-6 && Math.abs(dx) > 1e-6) {
        out.push({ j, axis: 'h', c: p[1], a: p[0], b: q[0], dir: dx > 0 ? 1 : -1 });
      } else if (Math.abs(dx) < 1e-6 && Math.abs(dy) > 1e-6) {
        out.push({ j, axis: 'v', c: p[0], a: p[1], b: q[1], dir: dy > 0 ? 1 : -1 });
      }
    }
    p = q;
  }
  return out;
}

const span = (s: Seg): [number, number] => (s.a < s.b ? [s.a, s.b] : [s.b, s.a]);

/** A straight stretch every lane of the bundle has in common: one segment of each lane, over `lo..hi` along `axis`. */
export interface Stretch {
  picks: Seg[];
  lo: number;
  hi: number;
  axis: 'h' | 'v';
  dir: 1 | -1;
}

/** The segment of one lane that runs beside `s0` (same axis and direction, within `reach` of it) and overlaps `lo..hi` the most. */
function besideSeg(segs: Seg[], s0: Seg, { lo, hi, reach }: { lo: number; hi: number; reach: number }): Seg | null {
  let pick: Seg | null = null,
    ov = 0;
  for (const s of segs) {
    if (s.axis !== s0.axis || s.dir !== s0.dir || Math.abs(s.c - s0.c) > reach) {
      continue;
    }
    const [a, b] = span(s),
      m = Math.min(b, hi) - Math.max(a, lo);
    if (m > ov) {
      ov = m;
      pick = s;
    }
  }
  return pick;
}

/** The common stretch that starts from segment `s0` of the first lane, or null when a lane has no segment beside it. */
function stretchFrom(segs: Seg[][], s0: Seg, pitch: number): Stretch | null {
  const reach = 4 * (segs.length - 1) * pitch,
    picks: Seg[] = [s0];
  let [lo, hi] = span(s0);
  for (const lane of segs.slice(1)) {
    const pick = besideSeg(lane, s0, { lo, hi, reach });
    if (!pick) {
      return null;
    }
    picks.push(pick);
    const [a, b] = span(pick);
    lo = Math.max(lo, a);
    hi = Math.min(hi, b);
  }
  return hi - lo > 0 ? { picks, lo, hi, axis: s0.axis, dir: s0.dir } : null;
}

/** The straight stretch every lane has in common (same axis, same direction, side by side): the longest one. */
export function commonStretch(segs: Seg[][], o: { pitch: number; axis?: 'h' | 'v' }): Stretch | null {
  let best: Stretch | null = null;
  for (const s0 of segs[0] ?? []) {
    if (o.axis && s0.axis !== o.axis) {
      continue;
    }
    const st = stretchFrom(segs, s0, o.pitch);
    if (st && (!best || st.hi - st.lo > best.hi - best.lo)) {
      best = st;
    }
  }
  return best;
}
