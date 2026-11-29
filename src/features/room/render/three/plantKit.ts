// What every plant builder shares (`plants3d.ts`): the up vector, the cyclic pick and one seeded random stream (its order is the plants' shape).
import { Vector3 } from 'three';

/** The `i`th of a list taken round and round. */
export function turn<T>(list: readonly T[], i: number): T {
  const v = list[i % list.length];
  if (v === undefined) {
    throw new Error('turn: an empty list');
  }
  return v;
}

export const UP = new Vector3(0, 1, 0);

let seedN = 29;
export const rnd = (): number => (seedN = (seedN * 16_807) % 2_147_483_647) / 2_147_483_647;
