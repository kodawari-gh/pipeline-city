// The skeleton paths of the wordmark font (type.ts): straight runs and corner arcs, so an end can be trimmed.
import type { Ctx } from './kit';
import type { G } from './typeglyph';

type Seg =
  | { arc: false; x0: number; y0: number; x1: number; y1: number; len: number }
  | { arc: true; cx: number; cy: number; r: number; a0: number; a1: number; len: number };

/** A path in the making: its segments so far and where the pen is. */
interface Trace {
  segs: Seg[];
  px: number;
  py: number;
}

/** A straight run from the pen to (x, y); a run of no length adds no segment. */
function lineTo(t: Trace, x: number, y: number) {
  const len = Math.hypot(x - t.px, y - t.py);
  if (len > 1e-9) {
    t.segs.push({ arc: false, x0: t.px, y0: t.py, x1: x, y1: y, len });
  }
  t.px = x;
  t.py = y;
}

/** An angle brought to within half a turn either way. */
function shortTurn(angle: number): number {
  let sw = angle;
  while (sw > Math.PI) {
    sw -= Math.PI * 2;
  }
  while (sw < -Math.PI) {
    sw += Math.PI * 2;
  }
  return sw;
}

/** The corner at point b, on the way from a to c, rounded to `radius` (clamped to its legs). */
function cornerAt(
  t: Trace,
  [[ax, ay], [bx, by], [qx, qy]]: readonly [[number, number], [number, number], [number, number]],
  radius: number,
) {
  let ux = ax - bx,
    uy = ay - by,
    vx = qx - bx,
    vy = qy - by;
  const l1 = Math.hypot(ux, uy),
    l2 = Math.hypot(vx, vy);
  let r = radius;
  if (r <= 1e-9 || l1 < 1e-9 || l2 < 1e-9) {
    lineTo(t, bx, by);
    return;
  }
  ux /= l1;
  uy /= l1;
  vx /= l2;
  vy /= l2;
  const th = Math.acos(Math.max(-1, Math.min(1, ux * vx + uy * vy)));
  if (th < 1e-4 || th > Math.PI - 1e-4) {
    lineTo(t, bx, by);
    return;
  }
  let d = r / Math.tan(th / 2);
  if (d > Math.min(l1, l2)) {
    d = Math.min(l1, l2);
    r = d * Math.tan(th / 2);
  }
  const t1x = bx + ux * d,
    t1y = by + uy * d,
    t2x = bx + vx * d,
    t2y = by + vy * d;
  const mx = ux + vx,
    my = uy + vy,
    ml = Math.hypot(mx, my),
    dc = r / Math.sin(th / 2),
    cx = bx + (mx / ml) * dc,
    cy = by + (my / ml) * dc;
  lineTo(t, t1x, t1y);
  const a0 = Math.atan2(t1y - cy, t1x - cx);
  const sw = shortTurn(Math.atan2(t2y - cy, t2x - cx) - a0);
  t.segs.push({ arc: true, cx, cy, r, a0, a1: a0 + sw, len: r * Math.abs(sw) });
  t.px = t2x;
  t.py = t2y;
}

/** A skeleton stroke: its n points, the radius each corner rounds to, and whether it closes on itself. */
interface Skeleton {
  n: number;
  X: (k: number) => number;
  Y: (k: number) => number;
  rv: (k: number) => number;
  closed: boolean;
}

/** The segments through a skeleton's points, corners rounded; `start` / `end` move an open path's ends. */
function path({ n, X, Y, rv, closed }: Skeleton, start: [number, number] | null, end: [number, number] | null): Seg[] {
  const t: Trace = { segs: [], px: 0, py: 0 };
  const point = (k: number): [number, number] => [X(k), Y(k)];
  const corner = (k: number) => {
    cornerAt(t, [point(k - 1), point(k), point(k + 1)], rv(k));
  };
  if (closed) {
    const sx = (X(0) + X(1)) / 2,
      sy = (Y(0) + Y(1)) / 2;
    t.px = sx;
    t.py = sy;
    for (let k = 1; k <= n; k++) {
      corner(k % n);
    }
    lineTo(t, sx, sy);
    return t.segs;
  }
  [t.px, t.py] = start ?? point(0);
  for (let k = 1; k < n - 1; k++) {
    corner(k);
  }
  lineTo(t, ...(end ?? point(n - 1)));
  return t.segs;
}

/** Cuts `t0` off the path's start and `t1` off its end (whole segments, then part of one). */
function cutEnds(segs: Seg[], t0: number, t1: number) {
  for (const [fromEnd, t] of [
    [false, t0],
    [true, t1],
  ] as const) {
    let left = t;
    while (segs.length > 0 && left > 0) {
      const s = segs.at(fromEnd ? -1 : 0);
      if (!s) {
        break;
      }
      if (left >= s.len - 1e-9) {
        left -= s.len;
        if (fromEnd) {
          segs.pop();
        } else {
          segs.shift();
        }
        continue;
      }
      const f = left / s.len;
      if (s.arc) {
        if (fromEnd) {
          s.a1 -= (s.a1 - s.a0) * f;
        } else {
          s.a0 += (s.a1 - s.a0) * f;
        }
      } else if (fromEnd) {
        s.x1 -= (s.x1 - s.x0) * f;
        s.y1 -= (s.y1 - s.y0) * f;
      } else {
        s.x0 += (s.x1 - s.x0) * f;
        s.y0 += (s.y1 - s.y0) * f;
      }
      s.len -= left;
      left = 0;
    }
  }
}

function emit(c: Ctx, segs: readonly Seg[], closed: boolean) {
  const [s0] = segs;
  if (!s0) {
    return;
  }
  if (s0.arc) {
    c.moveTo(s0.cx + Math.cos(s0.a0) * s0.r, s0.cy + Math.sin(s0.a0) * s0.r);
  } else {
    c.moveTo(s0.x0, s0.y0);
  }
  for (const s of segs) {
    if (s.arc) {
      c.arc(s.cx, s.cy, s.r, s.a0, s.a1, s.a1 < s.a0);
    } else {
      c.lineTo(s.x1, s.y1);
    }
  }
  if (closed) {
    c.closePath();
  }
}

/** The point `reach` past b, on the line from a to b. */
function beyond([ax, ay]: [number, number], [bx, by]: [number, number], reach: number): [number, number] {
  const dx = bx - ax,
    dy = by - ay,
    n = Math.hypot(dx, dy) || 1;
  return [bx + (dx / n) * reach, by + (dy / n) * reach];
}

/** x, y pairs without the points that repeat the one before them. */
function distinct(pts: Parameters<G['P']>[0]): number[] {
  const q: number[] = [];
  for (let k = 0; k < pts.length; k += 2) {
    const px = pts[k] ?? 0,
      py = pts[k + 1] ?? 0,
      n = q.length;
    if (n && Math.abs((q[n - 2] ?? 0) - px) < 1e-6 && Math.abs((q[n - 1] ?? 0) - py) < 1e-6) {
      continue;
    }
    q.push(px, py);
  }
  return q;
}

/** Adds one stroke of a glyph's skeleton (`G.P`) to the current path; `reach` is how far an extended end goes on. */
export function addRun(c: G['c'], reach: number, [pts, rad = 0, o = {}]: Parameters<G['P']>): void {
  const { closed = false, ext = 0, trim } = o,
    q = distinct(pts),
    n = q.length / 2,
    X = (k: number) => q[2 * ((k + n) % n)] ?? 0,
    Y = (k: number) => q[2 * ((k + n) % n) + 1] ?? 0,
    point = (k: number): [number, number] => [X(k), Y(k)];
  if (n < 2) {
    return;
  }
  const rv = (k: number) => Math.max(0, typeof rad === 'number' ? rad : (rad[closed ? k : k - 1] ?? 0));
  const segs = path(
    { n, X, Y, rv, closed },
    ext & 1 ? beyond(point(1), point(0), reach) : null,
    ext & 2 ? beyond(point(n - 2), point(n - 1), reach) : null,
  );
  if (trim && !closed) {
    cutEnds(segs, trim[0], trim[1]);
  }
  emit(c, segs, closed);
}
