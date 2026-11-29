/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
// The board drawing's copper: the buses' base strokes (the live layer lights the active ones), their vias and the pads they end on.

import type { Graphics } from 'pixi.js';
import { mix } from '@/core/render/ink';
import type { Scene } from './boardScene';
import { must } from './layout/geoBase';
import { tuneBump } from './layout/match';
import * as routes from './wiring/routes';
import { stitchVias } from './wiring/stitch';

/** A signal lane's pad: `w` wide. */
export interface PadLane {
  l: routes.Lane;
  w: number;
}

const POWER = new Set<string>(['pwr12', 'pwrcpu', 'vdimm', 'vcore']);
const ROUND = { cap: 'round', join: 'round' } as const;

type Points = routes.Lane['pts'];

function lengthOf(pts: Points): number {
  let total = 0;
  let prev: Points[number] | undefined;
  for (const q of pts) {
    if (prev) {
      total += Math.hypot(q[0] - prev[0], q[1] - prev[1]);
    }
    prev = q;
  }
  return total;
}

function trail(g: Graphics, pts: Points): void {
  for (const [i, [x, y]] of pts.entries()) {
    if (i === 0) {
      g.moveTo(x, y);
    } else {
      g.lineTo(x, y);
    }
  }
}

function strokeLane(g: Graphics, l: routes.Lane, pair = 0): void {
  const parts = routes.visibleParts(l);
  const offsets = pair === 0 ? [0] : [-pair, pair];
  for (const [pi, part] of parts.entries()) {
    for (const [k, off] of offsets.entries()) {
      let pts = off === 0 ? part : routes.offsetLine(part, off);
      // a pair's skew-tuning bump: one strand of the pair (alternating from lane to lane) steps out and back on the last stretch before the pad
      if (pair !== 0 && pi === parts.length - 1 && k === Math.floor(l.ph / 37) % 2) {
        pts = tuneBump(pts, Math.max(0, lengthOf(pts) - 90), off < 0 ? -1 : 1);
      }
      trail(g, pts);
    }
  }
}

function padPoly(g: Graphics, { l, w }: PadLane, end: 0 | 1): void {
  const n = l.pts.length,
    a = must(end === 0 ? l.pts[1] : l.pts[n - 2], 'lane point'),
    p = must(end === 0 ? l.pts[0] : l.pts[n - 1], 'lane end');
  const dx = p[0] - a[0],
    dy = p[1] - a[1],
    d = Math.hypot(dx, dy) || 1,
    ux = dx / d,
    uy = dy / d,
    nx = -uy,
    ny = ux;
  const L = 34;
  g.poly([
    p[0] - ux * L * 0.5 + (nx * w) / 2,
    p[1] - uy * L * 0.5 + (ny * w) / 2,
    p[0] + ux * L * 0.5 + (nx * w) / 2,
    p[1] + uy * L * 0.5 + (ny * w) / 2,
    p[0] + ux * L * 0.5 - (nx * w) / 2,
    p[1] + uy * L * 0.5 - (ny * w) / 2,
    p[0] - ux * L * 0.5 - (nx * w) / 2,
    p[1] - uy * L * 0.5 - (ny * w) / 2,
  ]);
}

/** A plated pad across each end of every signal lane (34 long, along the lane's last stretch). */
export function drawPads(g: Graphics, lanes: PadLane[], color: string): void {
  for (const lane of lanes) {
    for (const end of [0, 1] as const) {
      // (a lane that dives at its pin has no pad on the surface)
      if (end === 0 && (lane.l.hops?.[0]?.[0] ?? 99) < 20) {
        continue;
      }
      padPoly(g, lane, end);
    }
  }
  g.fill({ color, alpha: 0.9 });
}

const lanesOf = (b: routes.Bus): routes.Lane[] => [...b.lanes, ...(b.taps?.flatMap((t) => t.lanes) ?? [])];

function strokeAll(g: Graphics, lanes: routes.Lane[], pair: number): void {
  for (const l of lanes) {
    strokeLane(g, l, pair);
  }
}

/** Copper under the mask: each trace in a clear moat through the plane, thin (a pair: two strands, tight), a shade off the mask. */
function drawBus({ g, P }: Scene, b: routes.Bus, far: boolean): void {
  const power = POWER.has(b.id);
  const all = lanesOf(b);
  if (far && !power) {
    strokeAll(g, all, 0);
    g.stroke({ width: b.w * 1.2, color: P.trace, alpha: 0.5, ...ROUND });
    return;
  }
  const paired = !power && Boolean(b.pair);
  const pr = paired ? b.w * 0.3 : 0;
  const thin = paired ? 2.8 : 4;
  const sw = power ? b.w : thin;
  strokeAll(g, all, pr);
  g.stroke({ width: sw + (power ? 14 : 7), color: P.board, ...ROUND });
  strokeAll(g, all, pr);
  g.stroke({ width: sw, color: power ? P.pour : P.trace, ...ROUND });
}

/** A via at each end of every hop (the lane dives under what it crosses), the mask over it. */
function hopVias({ g, P }: Scene, lanes: routes.Lane[], drill: string): void {
  for (const l of lanes) {
    for (const s of (l.hops ?? []).flat()) {
      const [x, y] = routes.pointAt(l, s);
      g.circle(x, y, 8).fill({ color: P.tent });
      g.circle(x, y, 3.4).fill({ color: drill });
    }
  }
}

/** The ground stitching through the free plane. */
function groundVias({ g, P, geo }: Scene, lanes: routes.Lane[], drill: string): void {
  const vias = stitchVias(geo, lanes);
  for (const [x, y] of vias) {
    g.circle(x, y, 6);
  }
  g.fill({ color: P.tent, alpha: 0.5 });
  for (const [x, y] of vias) {
    g.circle(x, y, 2.4);
  }
  g.fill({ color: drill });
}

/**
 * The buses and their vias. Returns the buses and the signal lanes whose pads are drawn last, over the parts (`drawPads`).
 * `far`: for the far textures a thin trace is lost, so each lane is a wider, softer band of the same tone.
 */
export function drawCopper(sc: Scene, far: boolean): { buses: routes.Bus[]; pads: PadLane[] } {
  const buses = routes.buildBuses();
  const pads: PadLane[] = [];
  const drill = mix(sc.P.board, '#000000', 0.5);
  // (the slots' 12 V rail runs on an inner layer: nothing on the surface, the power lens still shows it)
  const surface = buses.filter((b) => b.id !== 'pwrpcie');
  for (const b of surface) {
    if (!POWER.has(b.id)) {
      pads.push(...lanesOf(b).map((l) => ({ l, w: b.pad ?? Math.min(b.w * 1.9, 20) })));
    }
    drawBus(sc, b, far);
  }
  for (const b of surface) {
    hopVias(sc, lanesOf(b), drill);
  }
  if (!far) {
    groundVias(
      sc,
      buses.flatMap((b) => lanesOf(b)),
      drill,
    );
  }
  return { buses, pads };
}
