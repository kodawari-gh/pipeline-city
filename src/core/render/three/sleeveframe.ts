// The frame a sleeve's rings sit in (sleeve.ts): the tangent along the strand's even samples, and a normal kept square to it.
import { num } from './cloth/num';

export type Vec = [number, number, number];

/** The unit tangent at sample `i` of the path `e`, from the samples on both sides, into `t`. */
export function tangent(e: Float64Array, i: number, t: Vec): void {
  const a = Math.max(0, i - 1),
    b = Math.min(e.length / 3 - 1, i + 1);
  const tx = num(e, b * 3) - num(e, a * 3),
    ty = num(e, b * 3 + 1) - num(e, a * 3 + 1),
    tz = num(e, b * 3 + 2) - num(e, a * 3 + 2);
  const tl = Math.hypot(tx, ty, tz) || 1;
  t[0] = tx / tl;
  t[1] = ty / tl;
  t[2] = tz / tl;
}

/** The world axis least along the tangent: the first normal, before it is made square to it. */
export function leastAxis([tx, ty, tz]: Vec): Vec {
  const ax = Math.abs(tx),
    ay = Math.abs(ty),
    az = Math.abs(tz);
  if (ax <= ay && ax <= az) {
    return [1, 0, 0];
  }
  return ay <= az ? [0, 1, 0] : [0, 0, 1];
}

/** `n` made square to the unit tangent `t`, of unit length. */
export function square(n: Vec, [tx, ty, tz]: Vec): void {
  const dt = n[0] * tx + n[1] * ty + n[2] * tz;
  n[0] -= tx * dt;
  n[1] -= ty * dt;
  n[2] -= tz * dt;
  const nl = Math.hypot(n[0], n[1], n[2]) || 1;
  n[0] /= nl;
  n[1] /= nl;
  n[2] /= nl;
}

export const cross = ([ax, ay, az]: Vec, [bx, by, bz]: Vec): Vec => [
  ay * bz - az * by,
  az * bx - ax * bz,
  ax * by - ay * bx,
];
