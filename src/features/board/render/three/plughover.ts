// Where a held plug rides (plughand3d.ts): over what is under the pointer, and clear of the walls and the parts. Pure geometry.
import type * as ropeTypes from '@/core/render/three/rope';

/** The walls and the parts a held plug keeps off. */
interface Space {
  planes?: readonly ropeTypes.Plane[];
  solids?: readonly ropeTypes.Solid[];
}
/** The pointer's ray `o + t·d` (`d` a unit vector). */
interface Ray {
  o: ropeTypes.V3;
  d: ropeTypes.V3;
}
/** Where the ray comes in past the glass (`tin`), and the nearest face it meets (`hit`, at cosine `cos`). */
interface Hit {
  tin: number;
  hit: number;
  cos: number;
}
type Axis = 0 | 1 | 2;

const AXES = [0, 1, 2] as const;
const dot = (a: ropeTypes.V3, b: ropeTypes.V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** The walls the ray meets: where it comes in, and the first floor past that. Null when it never comes in, or the floor is behind where it does. */
function planeHit({ o, d }: Ray, planes: readonly ropeTypes.Plane[], up: ropeTypes.V3): Hit | null {
  let tin = 0,
    hit = Infinity,
    cos = 1;
  for (const pl of planes) {
    const s = dot(o, pl.n) - pl.d,
      c = dot(d, pl.n);
    if (s < 0) {
      if (c <= 0) {
        return null;
      }
      tin = Math.max(tin, -s / c);
    } else if (c < 0 && dot(pl.n, up) > 0.5 && s / -c < hit) {
      hit = s / -c;
      cos = -c;
    }
  }
  return hit <= tin ? null : { tin, hit, cos };
}

/** Where the ray enters the part `b` and by which axis' face, or null when it misses it. */
function entry({ o, d }: Ray, b: ropeTypes.Solid): { t: number; axis: Axis } | null {
  let t0 = -Infinity,
    t1 = Infinity,
    axis: Axis = 0;
  for (const j of AXES) {
    if (Math.abs(d[j]) < 1e-9) {
      if (o[j] < b.min[j] || o[j] > b.max[j]) {
        return null;
      }
      continue;
    }
    const u = (b.min[j] - o[j]) / d[j],
      v = (b.max[j] - o[j]) / d[j];
    if (Math.min(u, v) > t0) {
      t0 = Math.min(u, v);
      axis = j;
    }
    t1 = Math.min(t1, Math.max(u, v));
    if (t0 > t1) {
      return null;
    }
  }
  return { t: t0, axis };
}

/** Closest solid the ray meets past `from.tin` and nearer than `from.hit`, with the cosine of that face. */
function closerSolidHit(ray: Ray, solids: readonly ropeTypes.Solid[], from: Hit): { hit: number; cos: number } {
  let { hit, cos } = from;
  for (const b of solids) {
    const e = entry(ray, b);
    if (e !== null && e.t >= from.tin && e.t < hit) {
      hit = e.t;
      cos = Math.abs(ray.d[e.axis]);
    }
  }
  return { hit, cos };
}

/**
 * Where a held plug rides under the pointer: `m` off the first face the ray meets past the glass, a part's or a floor's (a wall that faces `up`,
 * as the deck does), back along the ray (`m` over the cosine to the face, so it keeps `m` off a slanted face too). The walls round the sides do
 * not stop it (`keepClear` brings it back inside them at its depth), nor a part it is already in where it comes in. Null when the ray never comes
 * in, or meets nothing.
 */
export function hover(ray: Ray, env: Space, { m, up }: { m: number; up: ropeTypes.V3 }): ropeTypes.V3 | null {
  const floor = planeHit(ray, env.planes ?? [], up);
  if (floor === null) {
    return null;
  }
  const { hit, cos } = closerSolidHit(ray, env.solids ?? [], floor);
  if (!Number.isFinite(hit)) {
    return null;
  }
  const { o, d } = ray,
    t = Math.max(floor.tin, hit - m / Math.max(cos, 0.35));
  return [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];
}

/** Push `q` out through any wall it has come through, by the wall's amount plus `m`. */
function pushOutOfPlanes(q: ropeTypes.V3, planes: readonly ropeTypes.Plane[], m: number): void {
  for (const pl of planes) {
    const e = dot(q, pl.n) - pl.d - m;
    if (e < 0) {
      for (const j of AXES) {
        q[j] -= pl.n[j] * e;
      }
    }
  }
}

/** The nearest side of the part `s` (grown by `m`) across the view from `q` inside it: the axis to set, and where. */
function nearestSide(q: ropeTypes.V3, s: ropeTypes.Solid, m: number): { axis: Axis; to: number } {
  let axis: Axis = 0,
    gap = Infinity,
    to = 0;
  for (const j of [0, 1] as const) {
    const lo = s.min[j] - m,
      hi = s.max[j] + m;
    if (q[j] - lo < gap) {
      gap = q[j] - lo;
      axis = j;
      to = lo;
    }
    if (hi - q[j] < gap) {
      gap = hi - q[j];
      axis = j;
      to = hi;
    }
  }
  return { axis, to };
}

/** Moves `q` out of each part (grown by `m`) it is in; whether it was in any. */
function leaveSolids(q: ropeTypes.V3, env: Space, m: number): boolean {
  const inside = (x: ropeTypes.V3): boolean => (env.planes ?? []).every((pl) => dot(x, pl.n) - pl.d >= m);
  let moved = false;
  for (const s of env.solids ?? []) {
    if (!AXES.every((j) => q[j] > s.min[j] - m && q[j] < s.max[j] + m)) {
      continue;
    }
    moved = true;
    if (inside([q[0], q[1], s.max[2] + m])) {
      q[2] = s.max[2] + m;
    } else {
      const side = nearestSide(q, s, m);
      q[side.axis] = side.to;
    }
  }
  return moved;
}

/**
 * `p` kept `m` clear of the walls and out of the parts (both grown by `m`): over a part (toward the glass, +z) when that is inside the walls, else
 * out by the nearest side across the view (the shroud, which runs to the glass, puts it on its top).
 */
export function keepClear(p: ropeTypes.V3, env: Space, m: number): ropeTypes.V3 {
  const q: ropeTypes.V3 = [...p];
  // a few rounds: a part it is lifted over may stand in another
  for (let round = 0; round < 4; round++) {
    if (!leaveSolids(q, env, m)) {
      break;
    }
  }
  pushOutOfPlanes(q, env.planes ?? [], m);
  return q;
}
