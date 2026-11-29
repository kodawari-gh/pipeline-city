import type { Graphics } from 'pixi.js';
import * as layout from './layout/layout';
import { dashed, mix } from '@/core/render/ink';
import { metals } from './coolerHardware';
import * as frames from './radiatorFrame';
import type { Theme } from '@/core/render/theme';

// The liquid loop's two tubes (docs/render/board.md "Cooler"): their routes from the pump to the radiator, and their drawing.

type Pt = frames.Pt;

/** The loop's tubes: the sleeve's width. */
const TUBE_W = 92;

/** The point `i` of a route (negative: from its end). */
function pointAt(pts: Pt[], i: number): Pt {
  const p = pts.at(i);
  if (!p) {
    throw new Error(`a tube route has no point ${i}`);
  }
  return p;
}

/** One layer of a tube: its path, shifted by `offset`. */
function layer(
  g: Graphics,
  path: Pt[],
  { offset: [dx, dy] = [0, 0], ...style }: { offset?: Pt; width: number; color: string; alpha: number },
): void {
  const [x0, y0] = pointAt(path, 0);
  g.moveTo(x0 + dx, y0 + dy);
  for (const p of path.slice(1)) {
    g.lineTo(p[0] + dx, p[1] + dy);
  }
  g.stroke({ ...style, join: 'round', cap: 'butt' });
}

/** A hose clamp a little in from the end `p` of a sleeve that goes on to `q`: it hides the cut of the sleeve and holds it on the barb. */
function clamp(g: Graphics, T: Theme, [p, q]: [Pt, Pt]): void {
  const m = metals(T),
    l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1,
    ux = (q[0] - p[0]) / l,
    uy = (q[1] - p[1]) / l,
    cx = p[0] + ux * 34,
    cy = p[1] + uy * 34,
    nx = -uy * (TUBE_W / 2 - 2),
    ny = ux * (TUBE_W / 2 - 2);
  g.moveTo(cx - nx + 6, cy - ny + 10)
    .lineTo(cx + nx + 6, cy + ny + 10)
    .stroke({ width: 30, color: '#000000', alpha: 0.3, cap: 'round' });
  g.moveTo(cx - nx, cy - ny)
    .lineTo(cx + nx, cy + ny)
    .stroke({ width: 30, color: m.metal, cap: 'round' });
  g.moveTo(cx - nx, cy - ny)
    .lineTo(cx + nx, cy + ny)
    .stroke({ width: 10, color: m.hi, alpha: 0.9, cap: 'round' });
  g.moveTo(cx - nx * 0.6, cy - ny * 0.6)
    .lineTo(cx - nx * 0.6 + ux * 3, cy - ny * 0.6 + uy * 3)
    .stroke({ width: 8, color: '#000000', alpha: 0.5, cap: 'round' });
}

/** A rubber tube along `pts` (rounded corners): a drop shadow, the sleeve, a tinted core, a braid and a lit streak. */
export function tube(g: Graphics, T: Theme, { pts, tint }: { pts: Pt[]; tint: string }): void {
  layer(g, pts, { offset: [10, 18], width: TUBE_W + 2, color: '#000000', alpha: 0.32 });
  layer(g, pts, { width: TUBE_W, color: '#0c1226', alpha: 1 });
  layer(g, pts, { width: TUBE_W * 0.72, color: mix('#0c1226', tint, 0.38), alpha: 1 });
  dashed(g, pts, { dash: 5, gap: 9 });
  g.stroke({ width: TUBE_W * 0.93, color: '#ffffff', alpha: 0.07 });
  layer(g, pts, { offset: [-TUBE_W * 0.15, -TUBE_W * 0.15], width: 11, color: '#ffffff', alpha: 0.2 });
  clamp(g, T, [pointAt(pts, 0), pointAt(pts, 1)]);
  clamp(g, T, [pointAt(pts, -1), pointAt(pts, -2)]);
}

/** The point at `t` (0..1) of the uniform cubic B-spline segment of four control points. */
function splinePoint([p0, p1, p2, p3]: [Pt, Pt, Pt, Pt], t: number): Pt {
  const t2 = t * t,
    t3 = t2 * t;
  const b0 = (1 - t) ** 3 / 6,
    b1 = (3 * t3 - 6 * t2 + 4) / 6,
    b2 = (-3 * t3 + 3 * t2 + 3 * t + 1) / 6,
    b3 = t3 / 6;
  return [b0 * p0[0] + b1 * p1[0] + b2 * p2[0] + b3 * p3[0], b0 * p0[1] + b1 * p1[1] + b2 * p2[1] + b3 * p3[1]];
}

/**
 * A smooth curve along the corners of `ctrl` (a clamped uniform cubic B-spline): it leaves the first point along the first leg, arrives along the last one, and cuts every
 * corner into a sweep that stays inside the polyline, so a route laid round obstacles keeps clear of them.
 */
function smooth(ctrl: Pt[], per = 14): Pt[] {
  const first = pointAt(ctrl, 0),
    last = pointAt(ctrl, -1);
  const p = [first, first, ...ctrl, last, last],
    out: Pt[] = [];
  for (let i = 0; i + 3 < p.length; i++) {
    const seg: [Pt, Pt, Pt, Pt] = [pointAt(p, i), pointAt(p, i + 1), pointAt(p, i + 2), pointAt(p, i + 3)];
    for (let k = i === 0 ? 0 : 1; k <= per; k++) {
      out.push(splinePoint(seg, k / per));
    }
  }
  out[0] = first;
  out[out.length - 1] = last; // exactly the ends, not their float shadow
  return out;
}

/** The two lanes the tubes run along above the CPU. */
const Y_LOW = -880,
  Y_HIGH = -1010;

const up = (p: Pt): Pt => [p[0], p[1] - 240];

const mid = (y0: number, y1: number): number => (y0 + y1) / 2;

/**
 * The two tubes from the pump's ports (`a` west, `b` east, both on top of the head) to the radiator's barbs, nested so they do not cross: they rise to a lane of their
 * own, run along it to the side the radiator is on, then go on to its barbs (up through the case's top, or down a channel beside a side mount). The corners are
 * smoothed into sweeping curves (`smooth`); a route is a dense list of points along the curve, starting at its port and ending at its barb's tip.
 */
export function tubeRoutes(f: frames.RadiatorFit, a: Pt, b: Pt): [Pt[], Pt[]] {
  const ports = frames.radiatorPorts(f),
    [t0, t1] = ports.tips,
    run: Pt = [-ports.inward[0], -ports.inward[1]];
  // a straight lead-in over the barb, so every tube meets it square
  const lead = (t: Pt): Pt => [t[0] - run[0] * 340, t[1] - run[1] * 340];
  if (f.mount.side === 'top') {
    const [pw, pe] = t0[0] <= t1[0] ? [t0, t1] : [t1, t0];
    const [la, lb] = pw[0] < a[0] ? [Y_LOW, Y_HIGH] : [Y_HIGH, Y_LOW];
    return [
      smooth([a, up(a), [a[0], la], [pw[0], la], lead(pw), pw]),
      smooth([b, up(b), [b[0], lb], [pe[0], lb], lead(pe), pe]),
    ];
  }
  // the front's barbs face west, far across the board: the tubes run along their lanes under the regulator, cross the memory sockets low, then climb the free strip
  // between the M.2 sockets and the ATX plug and land level on their barbs. The upper lane turns first (nearer the sockets) and takes the northern barb, so the pair nests.
  const { m2 } = layout.BR,
    gap = layout.BR.atx.x - (m2.x + m2.w),
    xa = m2.x + m2.w + gap * 0.02,
    xb = m2.x + m2.w + gap * 0.3;
  return [
    smooth([a, up(a), [a[0], Y_HIGH], [xa, Y_HIGH], [xa, mid(Y_HIGH, t0[1])], [xa, t0[1]], lead(t0), t0]),
    smooth([b, up(b), [b[0], Y_LOW], [xb, Y_LOW], [xb, mid(Y_LOW, t1[1])], [xb, t1[1]], lead(t1), t1]),
  ];
}
