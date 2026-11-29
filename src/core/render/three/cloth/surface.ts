// The surface of a baked cloth as it lies (`bake.ts`): the sewn points welded, smoothed off the solid they lie on, the normals smooth over the
// seams. Pure maths.
import { num } from './num';
import type { ClothMesh } from './pattern';
import { gradient } from './solid';
import type * as solidTypes from './solid';

/** How the cloth as it lies is smoothed: `passes` times off `solid`, then set back `gap` off it. */
export interface Smoothing {
  passes: number;
  solid: solidTypes.Sdf;
  gap: number;
}

/**
 * Taubin smoothing over the welded points (`sum` holds each weld group's position at its root): each pass moves every point toward the
 * middle of its neighbours, then back out a little more, so the cloth loses its spikes and not its size. Then it is set back `gap` off the
 * solid it lies on.
 */
function relax(m: ClothMesh, sum: Float64Array, { passes, solid, gap }: Smoothing): void {
  const W = m.weld,
    nb = new Map<number, Set<number>>();
  for (let e = 0; e < m.edges.length; e += 2) {
    const a = num(W, num(m.edges, e)),
      b = num(W, num(m.edges, e + 1));
    nb.set(a, (nb.get(a) ?? new Set<number>()).add(b));
    nb.set(b, (nb.get(b) ?? new Set<number>()).add(a));
  }
  const roots = [...nb.keys()],
    next = new Float64Array(sum.length);
  for (let k = 0; k < 2 * passes; k++) {
    const f = k % 2 ? -0.53 : 0.5;
    for (const [r, set] of nb) {
      for (let c = 0; c < 3; c++) {
        let mid = 0;
        for (const j of set) {
          mid += num(sum, 3 * j + c);
        }
        const here = num(sum, 3 * r + c);
        next[3 * r + c] = here + f * (mid / set.size - here);
      }
    }
    for (const r of roots) {
      sum.set(next.subarray(3 * r, 3 * r + 3), 3 * r);
    }
  }
  setBack(sum, roots, { passes, solid, gap });
}

/** Moves each point of `roots` that lies nearer than `gap` to the solid back out to it. */
function setBack(sum: Float64Array, roots: readonly number[], { solid, gap }: Smoothing): void {
  const g: [number, number, number] = [0, 0, 0];
  for (const r of roots) {
    const x = num(sum, 3 * r),
      y = num(sum, 3 * r + 1),
      z = num(sum, 3 * r + 2),
      d = solid(x, y, z) - gap;
    if (d >= 0) {
      continue;
    }
    gradient(solid, [x, y, z], g);
    for (let c = 0; c < 3; c++) {
      sum[3 * r + c] = num(sum, 3 * r + c) - num(g, c) * d;
    }
  }
}

/** Each weld group's mean position, at its root. */
function weldedMeans({ n, weld }: ClothMesh, p: Float64Array): Float64Array {
  const sum = new Float64Array(3 * n),
    cnt = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const r = num(weld, i);
    cnt[r] = num(cnt, r) + 1;
    for (let c = 0; c < 3; c++) {
      sum[3 * r + c] = num(sum, 3 * r + c) + num(p, 3 * i + c);
    }
  }
  for (let i = 0; i < 3 * n; i++) {
    sum[i] = num(sum, i) / Math.max(1, num(cnt, Math.floor(i / 3)));
  }
  return sum;
}

/** The normals, smooth over the welded points. */
function smoothNormals({ n, weld: W, tris: T }: ClothMesh, pos: Float32Array): Float32Array {
  const nr = new Float64Array(3 * n);
  for (let t = 0; t < T.length; t += 3) {
    const a = 3 * num(T, t),
      b = 3 * num(T, t + 1),
      c = 3 * num(T, t + 2);
    const ux = num(pos, b) - num(pos, a),
      uy = num(pos, b + 1) - num(pos, a + 1),
      uz = num(pos, b + 2) - num(pos, a + 2);
    const vx = num(pos, c) - num(pos, a),
      vy = num(pos, c + 1) - num(pos, a + 1),
      vz = num(pos, c + 2) - num(pos, a + 2);
    const fx = uy * vz - uz * vy,
      fy = uz * vx - ux * vz,
      fz = ux * vy - uy * vx;
    for (const k of [num(T, t), num(T, t + 1), num(T, t + 2)]) {
      const r = 3 * num(W, k);
      nr[r] = num(nr, r) + fx;
      nr[r + 1] = num(nr, r + 1) + fy;
      nr[r + 2] = num(nr, r + 2) + fz;
    }
  }
  const nrm = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) {
    const r = 3 * num(W, i),
      l = Math.hypot(num(nr, r), num(nr, r + 1), num(nr, r + 2)) || 1;
    nrm[3 * i] = num(nr, r) / l;
    nrm[3 * i + 1] = num(nr, r + 1) / l;
    nrm[3 * i + 2] = num(nr, r + 2) / l;
  }
  return nrm;
}

/** The cloth's surface as it lies: welded positions (smoothed), smooth normals. */
export function surface(m: ClothMesh, p: Float64Array, s: Smoothing): { pos: Float32Array; nrm: Float32Array } {
  const { n } = m,
    sum = weldedMeans(m, p);
  if (s.passes > 0) {
    relax(m, sum, s);
  }
  const pos = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) {
    const r = 3 * num(m.weld, i);
    pos.set(sum.subarray(r, r + 3), 3 * i);
  }
  return { pos, nrm: smoothNormals(m, pos) };
}
