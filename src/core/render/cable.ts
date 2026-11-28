/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
import type { Graphics } from 'pixi.js';
import { must } from './must';
import { num } from './three/cloth/num';

// One look for every cable in the game (PSU leads, drive cables, fan cords, wall cords, the ISP lead, the ethernet and video cables).
// A cable is a sleeve with a shadow, a faint tint of its accent and a lit streak. A cable that is not routed along the board hangs and
// falls by the physics in `hanging.ts`. This file paints cables and routes the draped ones. Nothing here is random.
// docs/render/board.md "Cable look and physics".

export type Pt = [number, number];

/** The sleeve colour. Over the wall (dark theme) it is paler, with a halo, so it stays readable on the dark slats. */
export const sleeveOf = (wall = false): string => (wall ? '#36457a' : '#171d29');
const HALO = '#8fa3d6';

export interface CableLook {
  /** Sleeve width in world units. */
  w: number;
  /** The accent of the cable's family (power: yellow, drive: muted, ...): a faint tint over the sleeve. */
  accent: string;
  /** The cable runs over the wall (outside the case): a pale halo in the dark theme. */
  wall?: boolean;
  /** Short diagonal braid ticks across the sleeve (the fat PSU leads). */
  braid?: boolean;
  /** Draw the shadow (default true); a cable that lies on top of its own shadow layer turns it off. */
  shadow?: boolean;
  /** Draw the pale halo of a wall cable (default true); off where the cable is drawn again over itself. */
  halo?: boolean;
}

/** Point `i` of a line. */
const ptAt = (pts: readonly Pt[], i: number): Pt => must(pts[i], 'cable point');

const trace = (g: Graphics, pts: readonly Pt[], [dx, dy]: Pt = [0, 0]): void => {
  const [x0, y0] = ptAt(pts, 0);
  g.moveTo(x0 + dx, y0 + dy);
  for (let i = 1; i < pts.length; i++) {
    const [x, y] = ptAt(pts, i);
    g.lineTo(x + dx, y + dy);
  }
};

/** A parallel copy of a dense polyline at distance d (left of travel), for the lit streak. */
function shifted(pts: readonly Pt[], d: number): Pt[] {
  return pts.map((p, i): Pt => {
    const a = ptAt(pts, Math.max(0, i - 1)),
      b = ptAt(pts, Math.min(pts.length - 1, i + 1)),
      dx = b[0] - a[0],
      dy = b[1] - a[1],
      l = Math.hypot(dx, dy) || 1;
    return [p[0] - (dy / l) * d, p[1] + (dx / l) * d];
  });
}

/** Paint a cable's body along a dense centre line: shadow, halo, sleeve, accent tint, braid, lit streak and shade streak. */
export function paintCable(g: Graphics, pts: readonly Pt[], look: CableLook): void {
  if (pts.length < 2) {
    return;
  }
  const { w, accent } = look,
    wall = look.wall === true;
  if (look.shadow !== false) {
    trace(g, pts, [w * 0.14, w * 0.2]);
    g.stroke({ width: w + Math.max(4, w * 0.08), color: '#000000', alpha: 0.28, cap: 'round', join: 'round' });
  }
  if (wall && look.halo !== false) {
    trace(g, pts);
    g.stroke({ width: w * 2.2, color: HALO, alpha: 0.12, cap: 'round', join: 'round' });
    trace(g, pts);
    g.stroke({ width: w * 1.5, color: HALO, alpha: 0.28, cap: 'round', join: 'round' });
  }
  trace(g, pts);
  g.stroke({ width: w, color: sleeveOf(wall), cap: 'round', join: 'round' });
  trace(g, pts);
  g.stroke({ width: w, color: accent, alpha: 0.14, cap: 'round', join: 'round' });
  if (look.braid === true) {
    for (let i = 2; i < pts.length - 2; i += 2) {
      const a = ptAt(pts, i - 1),
        b = ptAt(pts, i + 1),
        [x, y] = ptAt(pts, i),
        dx = b[0] - a[0],
        dy = b[1] - a[1],
        l = Math.hypot(dx, dy) || 1;
      const nx = -dy / l,
        ny = dx / l,
        tx = dx / l,
        ty = dy / l,
        h = w * 0.46;
      g.moveTo(x + nx * h - tx * w * 0.16, y + ny * h - ty * w * 0.16).lineTo(
        x - nx * h + tx * w * 0.16,
        y - ny * h + ty * w * 0.16,
      );
    }
    g.stroke({ width: Math.max(3, w * 0.05), color: '#ffffff', alpha: 0.1 });
  }
  if (w >= 20) {
    trace(g, shifted(pts, -w * 0.24));
    g.stroke({ width: Math.max(3, w * 0.12), color: '#ffffff', alpha: 0.12, cap: 'round', join: 'round' });
    if (w >= 40) {
      trace(g, shifted(pts, w * 0.3));
      g.stroke({ width: w * 0.1, color: '#000000', alpha: 0.22, cap: 'round', join: 'round' });
    }
  }
}

/** The length of a polyline. */
export function pathLen(pts: readonly Pt[]): number {
  let len = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = ptAt(pts, i - 1),
      [bx, by] = ptAt(pts, i);
    len += Math.hypot(bx - ax, by - ay);
  }
  return len;
}

// ---------------------------------------------------------------- management (visual only)

/** A cable tie or a velcro strap round a cable at a point, square to it: a short dark band with a lit edge. */
export function paintTie(
  g: Graphics,
  { at, dir }: { at: Pt; dir: Pt },
  { w, accent }: { w: number; accent: string },
): void {
  const l = Math.hypot(dir[0], dir[1]) || 1,
    tx = dir[0] / l,
    ty = dir[1] / l,
    nx = -ty,
    ny = tx,
    h = w * 0.62,
    t = Math.max(8, w * 0.2);
  const quad = (o: number, th: number): void => {
    const cx = at[0] + tx * o,
      cy = at[1] + ty * o;
    g.poly([
      cx + nx * h - tx * th,
      cy + ny * h - ty * th,
      cx + nx * h + tx * th,
      cy + ny * h + ty * th,
      cx - nx * h + tx * th,
      cy - ny * h + ty * th,
      cx - nx * h - tx * th,
      cy - ny * h - ty * th,
    ]);
  };
  quad(0, t);
  g.fill({ color: '#0b0f18' });
  quad(0, t);
  g.stroke({ width: 3, color: accent, alpha: 0.7 });
  quad(-t * 0.2, t * 0.28);
  g.fill({ color: '#ffffff', alpha: 0.16 });
}

/** Ties along a dense path: one at every sharp bend (where the cable would spring away) and one every `every` units on a long run. */
export function tiePoints(pts: readonly Pt[], every = 1500, margin = 260): { at: Pt; dir: Pt }[] {
  const out: { at: Pt; dir: Pt }[] = [];
  const total = pathLen(pts);
  let s = 0,
    next = margin;
  for (let i = 1; i < pts.length; i++) {
    const a = ptAt(pts, i - 1),
      b = ptAt(pts, i),
      d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    while (next <= s + d && next < total - margin) {
      const f = d ? (next - s) / d : 0;
      out.push({ at: [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f], dir: [b[0] - a[0], b[1] - a[1]] });
      next += every;
    }
    s += d;
  }
  return out;
}

// ---------------------------------------------------------------- draping along a wall

/** Round the corners of a rectilinear route with radius r (clamped to half of each run), sampled densely (step ~ 24). */
export function roundedPath(pts: readonly Pt[], r: number, step = 24): Pt[] {
  const out: Pt[] = [ptAt(pts, 0)];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = ptAt(pts, i - 1),
      p = ptAt(pts, i),
      b = ptAt(pts, i + 1);
    const l1 = Math.hypot(p[0] - a[0], p[1] - a[1]),
      l2 = Math.hypot(b[0] - p[0], b[1] - p[1]);
    const k = Math.min(r, l1 / 2, l2 / 2);
    const s: Pt = [p[0] + ((a[0] - p[0]) / l1) * k, p[1] + ((a[1] - p[1]) / l1) * k];
    const e: Pt = [p[0] + ((b[0] - p[0]) / l2) * k, p[1] + ((b[1] - p[1]) / l2) * k];
    const n = Math.max(4, Math.ceil((Math.PI * k * 0.5) / step));
    for (let j = 0; j <= n; j++) {
      const t = j / n,
        u = 1 - t;
      out.push([u * u * s[0] + 2 * u * t * p[0] + t * t * e[0], u * u * s[1] + 2 * u * t * p[1] + t * t * e[1]]);
    }
  }
  out.push(ptAt(pts, pts.length - 1));
  // resample straight runs so glow pulses and braid ticks have points to land on
  const dense: Pt[] = [ptAt(out, 0)];
  for (let i = 1; i < out.length; i++) {
    const a = ptAt(out, i - 1),
      b = ptAt(out, i),
      d = Math.hypot(b[0] - a[0], b[1] - a[1]),
      n = Math.max(1, Math.ceil(d / step));
    for (let j = 1; j <= n; j++) {
      dense.push([a[0] + ((b[0] - a[0]) * j) / n, a[1] + ((b[1] - a[1]) * j) / n]);
    }
  }
  return dense;
}

export interface Clip {
  at: Pt;
  dir: Pt;
}

export interface DrapeOpts {
  /** Radius of the bends (clamped to half of each run). */
  radius?: number;
  /** How far a level run sags between its clips, as a fraction of the span between them. */
  sag?: number;
  /** A surface the cable lies on (screen y): nothing sags below it. */
  floor?: number;
  step?: number;
  /** Where the cable is pinned to the wall (points near its run, not at the corners): the sag is per span between them, and a clip is drawn there. */
  clips?: Pt[];
}

/** How level the line is at each point from `i0` to `i1`: over a wide window and then averaged, so a sag eases in and out round a bend. */
function easedLevel(line: Pt[], i0: number, i1: number): number[] {
  const level: number[] = [];
  for (let i = i0; i <= i1; i++) {
    const a = ptAt(line, Math.max(i0, i - 6)),
      b = ptAt(line, Math.min(i1, i + 6)),
      dx = b[0] - a[0],
      dy = b[1] - a[1];
    level.push((dx * dx) / (dx * dx + dy * dy || 1));
  }
  return level.map((_, k) => {
    let sum = 0,
      n = 0;
    for (let j = Math.max(0, k - 8); j <= Math.min(level.length - 1, k + 8); j++) {
      sum += num(level, j);
      n++;
    }
    return (sum / n) ** 2;
  });
}

/**
 * A cable that runs along a wall through the waypoints of `route`: its corners are cut into sweeping bends, and every interior waypoint is a clip
 * that pins it to the wall (the cable passes through it). Between two clips a level run hangs in a shallow sag; a plumb run stays plumb. Returns the
 * dense centre line and the clips (with the cable's direction there). No angular corner is left unless a clip is there to justify it.
 */
export function drape(route: Pt[], o: DrapeOpts = {}): { path: Pt[]; clips: Clip[] } {
  const step = o.step ?? 24;
  // a corner is cut into a bend; the clip sits on the cable at the nearest point to its waypoint
  const path = roundedPath(route, o.radius ?? 520, step);
  const pinAt = (w: Pt): number => {
    let k = 0,
      best = Infinity;
    for (const [i, p] of path.entries()) {
      const d = Math.hypot(p[0] - w[0], p[1] - w[1]);
      if (d < best) {
        best = d;
        k = i;
      }
    }
    return k;
  };
  const idx = [0, ...(o.clips ?? []).map((w) => pinAt(w)), path.length - 1].toSorted((a, b) => a - b);
  const sag = o.sag ?? 0.05,
    orig = path.map((p): Pt => [p[0], p[1]]);
  for (let s = 0; s + 1 < idx.length; s++) {
    const i0 = num(idx, s),
      i1 = num(idx, s + 1);
    if (i1 - i0 < 2) {
      continue;
    }
    const [x0, y0] = ptAt(path, i0),
      [x1, y1] = ptAt(path, i1),
      span = Math.hypot(x1 - x0, y1 - y0);
    const eased = easedLevel(orig, i0, i1); // from the untouched line
    for (let i = i0 + 1; i < i1; i++) {
      const u = (i - i0) / (i1 - i0),
        [x, level] = ptAt(orig, i),
        y = level + sag * span * 4 * u * (1 - u) * num(eased, i - i0);
      path[i] = [x, o.floor === undefined ? y : Math.min(y, o.floor)];
    }
  }
  const clips = idx.slice(1, -1).map((i): Clip => {
    const a = ptAt(path, Math.max(0, i - 1)),
      b = ptAt(path, Math.min(path.length - 1, i + 1));
    return { at: ptAt(path, i), dir: [b[0] - a[0], b[1] - a[1]] };
  });
  return { path, clips };
}
