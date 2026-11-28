// The winding of a sewn cloth's triangles (pattern.ts): one way over the whole, its faces looking out. Pure maths.

import { num } from './num';
import { sideKey } from './outline';

/** The triangles, and the point each point welds into. */
interface Welded {
  tris: Uint32Array;
  weld: Int32Array;
}

/** The walk over the triangles: those on each side, those already turned, and those whose neighbours wait. */
interface Walk {
  sides: Map<string, number[]>;
  seen: Uint8Array;
  todo: number[];
}

/** The welded points of triangle `t`'s side `e`, in the way it runs. */
const sideOf = ({ tris, weld }: Welded, t: number, e: number): [number, number] => [
  num(weld, num(tris, 3 * t + e)),
  num(weld, num(tris, 3 * t + ((e + 1) % 3))),
];

/** The triangles on each side, by its welded points. */
function trianglesBySide(w: Welded): Map<string, number[]> {
  const sides = new Map<string, number[]>();
  for (let t = 0; t < w.tris.length / 3; t++) {
    for (let e = 0; e < 3; e++) {
      const k = sideKey(...sideOf(w, t, e));
      const l = sides.get(k);
      if (l) {
        l.push(t);
      } else {
        sides.set(k, [t]);
      }
    }
  }
  return sides;
}

/** Does triangle `t` run from welded u to welded v along one of its sides. */
const runs = (w: Welded, t: number, [u, v]: readonly [number, number]): boolean =>
  [0, 1, 2].some((e) => {
    const [a, b] = sideOf(w, t, e);
    return a === u && b === v;
  });

/** Winds triangle `t` the other way. */
function turn(tris: Uint32Array, t: number): void {
  const b = num(tris, 3 * t + 1);
  tris[3 * t + 1] = num(tris, 3 * t + 2);
  tris[3 * t + 2] = b;
}

/** Turns the neighbours of `t` not yet seen to agree with it, and queues them. */
function spread(w: Welded, t: number, { sides, seen, todo }: Walk): void {
  for (let e = 0; e < 3; e++) {
    const side = sideOf(w, t, e);
    for (const o of sides.get(sideKey(...side)) ?? []) {
      if (seen[o] === 0) {
        seen[o] = 1;
        if (runs(w, o, side)) {
          turn(w.tris, o);
        }
        todo.push(o);
      }
    }
  }
}

/** Turns the triangles so that each side two of them share runs one way in one and the other way in the other. */
function align(w: Welded): void {
  const m = w.tris.length / 3,
    walk: Walk = { sides: trianglesBySide(w), seen: new Uint8Array(m), todo: [] };
  for (let s = 0; s < m; s++) {
    if (walk.seen[s] === 0) {
      walk.seen[s] = 1;
      walk.todo.push(s);
      for (let t = walk.todo.pop(); t !== undefined; t = walk.todo.pop()) {
        spread(w, t, walk);
      }
    }
  }
}

/** The middle of the points (x, y, z each). */
function middle(pos: Float64Array): [number, number, number] {
  let cx = 0,
    cy = 0,
    cz = 0;
  const n = pos.length / 3;
  for (let i = 0; i < n; i++) {
    cx += num(pos, 3 * i);
    cy += num(pos, 3 * i + 1);
    cz += num(pos, 3 * i + 2);
  }
  return [cx / n, cy / n, cz / n];
}

/** How much the faces look away from the point `c`, summed over all of them. */
function facingOut(tris: Uint32Array, pos: Float64Array, [cx, cy, cz]: readonly [number, number, number]): number {
  const at = (i: number) => num(pos, i);
  let out = 0;
  for (let t = 0; t < tris.length / 3; t++) {
    const a = 3 * num(tris, 3 * t),
      b = 3 * num(tris, 3 * t + 1),
      c = 3 * num(tris, 3 * t + 2);
    const ux = at(b) - at(a),
      uy = at(b + 1) - at(a + 1),
      uz = at(b + 2) - at(a + 2);
    const vx = at(c) - at(a),
      vy = at(c + 1) - at(a + 1),
      vz = at(c + 2) - at(a + 2);
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    out +=
      nx * ((at(a) + at(b) + at(c)) / 3 - cx) +
      ny * ((at(a + 1) + at(b + 1) + at(c + 1)) / 3 - cy) +
      nz * ((at(a + 2) + at(b + 2) + at(c + 2)) / 3 - cz);
  }
  return out;
}

/**
 * Turn the triangles so that each side two of them share (over the welded points) runs one way in one and the other way in the other, then
 * the whole so that the faces look away from the garment's middle. Changes `tris` in place.
 */
export function orient(tris: Uint32Array, weld: Int32Array, pos: Float64Array): void {
  align({ tris, weld });
  if (facingOut(tris, pos, middle(pos)) < 0) {
    for (let t = 0; t < tris.length / 3; t++) {
      turn(tris, t);
    }
  }
}
