// The cars' cut to the eye's frustum (`cars.ts`): the balls round a car, where one stands to the planes, and the stretch of a route in view.
import type * as threeTypes from 'three';
import { must } from './carInstances';
import { GRID } from './plan';
import type * as trafficTypes from './traffic';

/** Half the width of the avenue the window looks down (m). */
export const AVENUE_HALF = GRID.avenue / 2;
/** Whether a route is a lane of the avenue the window looks down: it runs along the avenue, within its width (a street that crosses it is not). */
export const ownAvenue = (rt: { x: number; dx: number }): boolean =>
  Math.abs(rt.dx) < 0.5 && Math.abs(rt.x - GRID.av0) <= AVENUE_HALF;
/** A ball round a car (m: its radius; its middle at half that height), for the eye's frustum. */
export const CAR_R = 3;
/**
 * Balls on the road under a car's middle (m: their radii): one round its soft shadow and its body, one round its lamps' pools too (they
 * reach 17 m ahead). A moving car is placed only where its ball meets the eye's frustum.
 */
export const SHADE_R = CAR_R * 1.5,
  POOL_R = 17.5;

/** Where a ball stands to a frustum: -1 out of it, else the planes it crosses (a bit each, so 0 when it is wholly in it). */
export function within(f: threeTypes.Frustum, b: threeTypes.Sphere): number {
  let cut = 0;
  for (let i = 0; i < 6; i++) {
    const d = must(f.planes[i]).distanceToPoint(b.center);
    if (d < -b.radius) {
      return -1;
    }
    if (d < b.radius) {
      cut |= 1 << i;
    }
  }
  return cut;
}

/** Does the frustum hold a car on the road at `at`, its ball of radius `CAR_R`, given the planes its cell crosses (`within`; 0: the cell is wholly in)? */
export function holds(f: threeTypes.Frustum, cut: number, at: { x: number; z: number }): boolean {
  if (!cut) {
    return true;
  }
  for (let q = 0; q < 6; q++) {
    if (!(cut & (1 << q))) {
      continue;
    }
    const p = must(f.planes[q]),
      n = p.normal;
    if (n.x * at.x + n.y * (CAR_R / 2) + n.z * at.z + p.constant < -CAR_R) {
      return false;
    }
  }
  return true;
}

/** A ball along a route: its middle `y` over the road, its radius `r`; the stretch it finds goes in `out`. */
export interface Probe {
  y: number;
  r: number;
  out: number[];
}

/**
 * The stretch of a route where a ball of radius `r`, its middle `y` over the road at a car's middle, meets the frustum (each plane, as
 * `Frustum.intersectsSphere`): the cars' middles from `out[0]` to `out[1]` m along it (none when `out[0] > out[1]`); all of it with no `seen`.
 */
export function reach(rt: trafficTypes.Route, seen: threeTypes.Frustum | undefined, { y, r, out }: Probe): void {
  let lo = -Infinity,
    hi = Infinity;
  for (const p of seen?.planes ?? []) {
    const n = p.normal,
      a = n.x * rt.dx + n.z * rt.dz,
      b = n.x * rt.x + n.y * y + n.z * rt.z + p.constant + r;
    if (a > 0) {
      lo = Math.max(lo, -b / a);
    } else if (a < 0) {
      hi = Math.min(hi, -b / a);
    } else if (b < 0) {
      lo = Infinity;
      hi = -Infinity;
    }
  }
  out[0] = lo;
  out[1] = hi;
}
