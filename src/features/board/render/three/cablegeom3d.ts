// A draggable cable's geometry (cablerig3d.ts): a socket's seat, a plug's pose, the strands' ends carried between them, and the polylines the
// strands run along.
import { Quaternion, Vector3 } from 'three';
import { dist, lengthOf } from '@/core/render/three/rope';
import type * as ropeTypes from '@/core/render/three/rope';

/** A socket's mouth and the way a plug pulls out of it (a unit vector). */
export interface Seat {
  at: ropeTypes.V3;
  axis: ropeTypes.V3;
}
/** A plug's place: its pivot (the mouth's point on the plug) and its turn from the seated pose. Seated is { at: seat.at, q: identity }. */
export interface Pose {
  at: ropeTypes.V3;
  q: Quaternion;
}

export const V = (p: ropeTypes.V3): Vector3 => new Vector3(p[0], p[1], p[2]);
export const T = (v: Vector3): ropeTypes.V3 => [v.x, v.y, v.z];

/** A strand's exit (at the seat) carried to a pose. */
export function exitAt(e: ropeTypes.RopeEnd, seat: Seat, pose: Pose): ropeTypes.RopeEnd {
  const from = V(e.at).sub(V(seat.at)),
    at = from.applyQuaternion(pose.q).add(V(pose.at)),
    dir = V(e.dir).applyQuaternion(pose.q);
  return { at: T(at), dir: T(dir) };
}

/** The middle of some ends, and their mean direction. */
export function middle(ends: readonly ropeTypes.RopeEnd[]): ropeTypes.RopeEnd {
  const at = new Vector3(),
    dir = new Vector3();
  for (const e of ends) {
    at.add(V(e.at));
    dir.add(V(e.dir));
  }
  return {
    at: T(at.divideScalar(Math.max(1, ends.length))),
    dir: T(dir.lengthSq() > 0 ? dir.normalize() : dir.set(0, 0, 1)),
  };
}

/** The pose of a plug hanging at a cable's tip: its strands' middle on the tip, the cable leaving it back along the tip's direction (`free` of the turn there, `freedom`). */
export function poseOnTip(
  seat: Seat,
  exits: readonly ropeTypes.RopeEnd[],
  { at, dir, free = 1 }: { at: ropeTypes.V3; dir: ropeTypes.V3; free?: number },
): Pose {
  const m = middle(exits),
    back = V(dir).negate().normalize(),
    full = new Quaternion().setFromUnitVectors(V(m.dir), back),
    q = new Quaternion().slerp(full, free),
    off = V(m.at).sub(V(seat.at)).applyQuaternion(q);
  return { at: T(V(at).sub(off)), q };
}

/**
 * `p` pulled back toward `from` to stay within `reach` of it. With `n` (a unit normal) it keeps its height along `n` and comes in along the plane
 * square to it: a plug held over the board stays over it, never drawn down toward a grommet behind it.
 */
export function withinReach(
  p: ropeTypes.V3,
  from: ropeTypes.V3,
  { reach, n }: { reach: number; n?: ropeTypes.V3 | undefined },
): ropeTypes.V3 {
  const d: ropeTypes.V3 = [p[0] - from[0], p[1] - from[1], p[2] - from[2]],
    h = n ? d[0] * n[0] + d[1] * n[1] + d[2] * n[2] : 0;
  const u: ropeTypes.V3 = n ? [d[0] - n[0] * h, d[1] - n[1] * h, d[2] - n[2] * h] : d,
    l = Math.hypot(...u),
    R = Math.sqrt(Math.max(0, reach * reach - h * h));
  if (l <= R) {
    return p;
  }
  const k = R / l,
    o: ropeTypes.V3 = n ? [from[0] + n[0] * h, from[1] + n[1] * h, from[2] + n[2] * h] : from;
  return [o[0] + u[0] * k, o[1] + u[1] * k, o[2] + u[2] * k];
}

/** `pts` resampled to `n` points evenly along its length. */
export function resample(pts: readonly ropeTypes.V3[], n: number): ropeTypes.V3[] {
  if (pts.length === n) {
    return pts.map(([x, y, z]): ropeTypes.V3 => [x, y, z]);
  }
  const total = lengthOf(pts);
  return Array.from({ length: n }, (_, i) => along(pts, (total * i) / Math.max(1, n - 1)).at);
}

/** The point of a polyline `s` along it (held to its ends) and the way it runs there (a polyline with no length runs along +z). */
export function along(pts: readonly ropeTypes.V3[], s: number): { at: ropeTypes.V3; dir: ropeTypes.V3 } {
  let acc = 0,
    dir: ropeTypes.V3 = [0, 0, 1],
    seen = false,
    a = pts.at(0);
  for (let i = 1; i < pts.length; i++) {
    const b = pts[i];
    if (!a || !b) {
      break;
    }
    const l = dist(a, b);
    if (l > 0) {
      dir = [(b[0] - a[0]) / l, (b[1] - a[1]) / l, (b[2] - a[2]) / l];
      seen = true;
    }
    if (l > 0 && (s <= acc + l || i === pts.length - 1)) {
      const u = Math.min(1, Math.max(0, (s - acc) / l));
      return { at: [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u], dir };
    }
    acc += l;
    a = b;
  }
  const [x, y, z] = pts.at(-1) ?? [0, 0, 0];
  return { at: [x, y, z], dir: seen ? dir : [0, 0, 1] };
}

/** The first `f` (0 to 1) of a polyline by length, as `n` points spread evenly over that part (at 0 all of them lie on its start). */
export function prefixOf(pts: readonly ropeTypes.V3[], f: number, n = pts.length): ropeTypes.V3[] {
  const want = lengthOf(pts) * Math.min(1, Math.max(0, f));
  return Array.from({ length: n }, (_, i) => along(pts, (want * i) / Math.max(1, n - 1)).at);
}
