// The shape of a routed wire: drop the points a straight run does not need, and stretch a hop across a gutter into a jog.
import type * as cpuplan from './cpuplan';

/** The corners of a path: repeated points and the middle points of straight runs dropped. */
export function corners(pts: cpuplan.Pt[]): cpuplan.Pt[] {
  const out: cpuplan.Pt[] = [];
  for (const p of pts) {
    const v = out.at(-1);
    if (v && v[0] === p[0] && v[1] === p[1]) {
      continue;
    }
    const u = out.at(-2);
    if (u && v && ((u[0] === v[0] && v[0] === p[0]) || (u[1] === v[1] && v[1] === p[1]))) {
      out.pop();
    }
    out.push(p);
  }
  return out;
}

/** Where two spans face each other along enough of their length: the two places along it where the jog leaves and arrives. */
function jogAlong(a: { at: number; len: number }, b: { at: number; len: number }): [number, number] | undefined {
  const lo = Math.max(a.at, b.at) + 10;
  const hi = Math.min(a.at + a.len, b.at + b.len) - 10;
  return hi - lo < 24 ? undefined : [lo + (hi - lo) * 0.2, lo + (hi - lo) * 0.8];
}

/**
 * Two blocks side by side are joined by a hop across the gutter that is only a few units long, which reads as a stub, not a wire. Where the blocks
 * face each other along enough of their edges, the hop becomes a jog: out of one block high on its edge, along the gutter, into the other low on
 * its edge, so the trace is long enough to see and to run a pulse along.
 */
export function jog(ra: cpuplan.Rect, rb: cpuplan.Rect, pts: cpuplan.Pt[]): cpuplan.Pt[] {
  const [p, q] = pts;
  if (pts.length !== 2 || !p || !q) {
    return pts;
  }
  if (p[1] === q[1] && Math.abs(q[0] - p[0]) <= 40) {
    const along = jogAlong({ at: ra.y, len: ra.h }, { at: rb.y, len: rb.h });
    if (!along) {
      return pts;
    }
    const [y1, y2] = along;
    const mx = (p[0] + q[0]) / 2;
    return [
      [p[0], y1],
      [mx, y1],
      [mx, y2],
      [q[0], y2],
    ];
  }
  if (p[0] === q[0] && Math.abs(q[1] - p[1]) <= 40) {
    const along = jogAlong({ at: ra.x, len: ra.w }, { at: rb.x, len: rb.w });
    if (!along) {
      return pts;
    }
    const [x1, x2] = along;
    const my = (p[1] + q[1]) / 2;
    return [
      [x1, p[1]],
      [x1, my],
      [x2, my],
      [x2, q[1]],
    ];
  }
  return pts;
}
