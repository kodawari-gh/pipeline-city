// The airflow lens's lanes of the components' own fans (cooler, graphics cards, sinks, PSU), and the heat a stream of its own takes up.
import { mkLane, pointAt, roundedPath } from '@/features/board/render/wiring/routes';
import type * as layout from '@/features/board/render/layout/layout';
import type { AirFan } from '@/core/render/airsource';
import { clipPath, dist, mid } from './airMath';
import type { LaneCtx } from './airLanes';
import type { AirLane, AirZone, Pt } from './airTypes';

/** How far a component's own fan blows (world units) before its air joins the case's. */
const LOCAL_REACH = 1900;
const REACH = 900;

/** The nearest of the ways out: the first of those at the least distance. */
function nearest(from: Pt, first: Pt, rest: Pt[]): Pt {
  let best = first;
  for (const p of rest) {
    if (dist(from, p) < dist(from, best)) {
      best = p;
    }
  }
  return best;
}

function spanOf(f: AirFan): layout.Rect {
  return f.rotor ? { x: f.rotor.x - f.rotor.r, y: f.rotor.y - f.rotor.r, w: 2 * f.rotor.r, h: 2 * f.rotor.r } : f.rect;
}

function localLane(f: AirFan, from: Pt, to: Pt): Omit<AirLane, 'state'> {
  // a part that knows its own way (the PSU: in from below, out the rear) says so; the rest blow a short stream toward the nearest way out
  const pts = f.path
    ? roundedPath(f.path, 300, 60)
    : clipPath(roundedPath([from, [(from[0] + to[0]) / 2, from[1]], to], 300, 60), LOCAL_REACH);
  return {
    id: `fan.${f.id}`,
    pts,
    intake: false,
    kind: 'local',
    port: from,
    span: spanOf(f),
    channel: f.path !== undefined,
    strength: 1,
    fanIds: [f.id],
    local: true,
    picks: [],
    ...(f.ring !== undefined && f.ring !== 0 ? { ring: f.ring } : {}),
  };
}

/** A short stream from each local fan toward the nearest way out of the case: the rear, or a top fan's mount (`tops`). */
export function localLanes(fans: AirFan[], c: LaneCtx, tops: layout.Rect[]): AirLane[] {
  const rear: Pt = [c.rearX + 80, c.rearY];
  const outlets = tops.map((r): Pt => [mid(r)[0], r.y + r.h]);
  const lanes: AirLane[] = [];
  for (const f of fans) {
    if (f.noStream === true) {
      continue;
    }
    const from: Pt = f.rotor ? [f.rotor.x, f.rotor.y] : mid(f.rect);
    const lane = localLane(f, from, nearest(from, rear, outlets));
    if (lane.pts.length > 1) {
      lanes.push({ ...lane, state: c.running ? 'on' : 'idle' });
    }
  }
  return lanes;
}

/** The place a lane passes closest to a point: how far, and where along the lane (0..1). */
function closest(pts: Pt[], at: Pt): { d: number; u: number } {
  const ln = mkLane(pts);
  let best = { d: Infinity, u: 0 };
  for (let k = 0; k <= 40; k++) {
    const d = dist(at, pointAt(ln, (k / 40) * ln.len));
    if (d < best.d) {
      best = { d, u: k / 40 };
    }
  }
  return best;
}

/** The heat a channel's air takes up: every zone it passes within reach, at the place it passes closest (the case's air is carried by the field, which does this per particle). */
export function pickHeat(lanes: AirLane[], zones: AirZone[]): void {
  for (const l of lanes) {
    if (l.channel !== true) {
      continue;
    }
    for (const z of zones) {
      const reach = Math.max(z.rect.w, z.rect.h) / 2 + REACH;
      const { d, u } = closest(l.pts, mid(z.rect));
      if (d < reach && z.heat > 0.02) {
        l.picks.push({ u, heat: z.heat * (1 - d / reach) * 0.8 });
      }
    }
  }
}
