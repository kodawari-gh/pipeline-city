// The road's paint near the window (`street.ts`): the avenues' double centre line, the dashes between the lanes, the lines along the parking,
// the streets' centre dashes, the zebras and the stop lines before them (traffic keeps right: `LANES`).
import type { Group } from 'three';
import type { Kit } from './kit';
import { block } from './parts';
import { GRID, LANES, avenueX, streetZ } from './plan';

/** A painted line's height over the road. */
export const PAINT = 0.006;

/** The stretch of an avenue between two streets (j = -1: from our pavement to the first), along z. */
interface Stretch {
  x: number;
  j: number;
  z0: number;
  z1: number;
}

/** The lines along a stretch: the double centre line, the lanes' dashes, the lines along the parking. */
function lanePaint(g: Group, k: Kit, { x, z0, z1 }: Stretch): void {
  const A = LANES.avenue;
  for (const dx of [-0.2, 0.2]) {
    g.add(block(k.yellow, [x + dx - 0.06, 0, z0 + 3, x + dx + 0.06, PAINT, z1 - 3]));
  }
  for (const lx of [-A.dash, A.dash]) {
    for (let z = z1 - 4; z > z0 + 4; z -= 9) {
      g.add(block(k.paint, [x + lx - 0.07, 0, z - 3, x + lx + 0.07, PAINT, z]));
    }
  }
  for (const lx of [-A.edge, A.edge]) {
    g.add(block(k.paint, [x + lx - 0.06, 0, z0 + 2, x + lx + 0.06, PAINT, z1 - 2]));
  }
}

/**
 * The zebras across the avenue at the street's pavements: the traffic toward us stops before the near one (west half), the traffic away before
 * the far one (east half).
 */
function avenueZebras(g: Group, k: Kit, { x, j, z0, z1 }: Stretch): void {
  const road = GRID.avenue / 2 - GRID.walk;
  for (const [zc, side] of [
    [z1 + 1.8, 1],
    [z0 - 1.8, -1],
  ] as const) {
    if (j < 0 && side > 0) {
      continue;
    }
    for (let s = -road + 0.4; s < road - 0.4; s += 1.1) {
      g.add(block(k.paint, [x + s, 0, zc - 1.6, x + s + 0.6, PAINT, zc + 1.6]));
    }
    const [x0, x1] = side > 0 ? [x - road, x] : [x, x + road];
    g.add(block(k.paint, [x0, 0, zc - side * 2.4 - 0.2, x1, PAINT, zc - side * 2.4 + 0.2]));
  }
}

/** A street between two avenues (i and i + 1) at z: its centre dashes, its zebras and its stop lines. */
function streetStretch(g: Group, k: Kit, [i, z]: readonly [number, number]): void {
  const sroad = GRID.street / 2 - GRID.walk,
    x0 = avenueX(i) + GRID.avenue / 2,
    x1 = avenueX(i + 1) - GRID.avenue / 2;
  for (let x = x0 + 4; x < x1 - 6; x += 7) {
    g.add(block(k.paint, [x, 0, z - 0.07, x + 3, PAINT, z + 0.07]));
  }
  for (const xc of [x0 - 1.8, x1 + 1.8]) {
    for (let s = -sroad + 0.4; s < sroad - 0.4; s += 1.1) {
      g.add(block(k.paint, [xc - 1.6, 0, z + s, xc + 1.6, PAINT, z + s + 0.6]));
    }
  }
  // the stop lines: westbound on the far half before the avenue at x0, eastbound on the near half before the one at x1
  g.add(
    block(k.paint, [x0 + 0.4, 0, z - sroad, x0 + 0.8, PAINT, z]),
    block(k.paint, [x1 - 0.8, 0, z, x1 - 0.4, PAINT, z + sroad]),
  );
}

export function roadPaint(g: Group, k: Kit): void {
  for (let i = -3; i <= 3; i++) {
    for (let j = -1; j < 8; j++) {
      const z1 = j < 0 ? 2 : streetZ(j) - GRID.street / 2,
        stretch = { x: avenueX(i), j, z0: streetZ(j + 1) + GRID.street / 2, z1 };
      if (j >= 0) {
        lanePaint(g, k, stretch);
      }
      avenueZebras(g, k, stretch);
    }
  }
  for (let j = 0; j < 8; j++) {
    for (let i = -4; i < 4; i++) {
      streetStretch(g, k, [i, streetZ(j)]);
    }
  }
}
