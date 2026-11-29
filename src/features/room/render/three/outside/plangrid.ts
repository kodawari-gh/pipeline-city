// The city's ground (`plan.ts`): the random source, the grid of streets and avenues, the downtown cores and the parks. Pure.

/** A small seeded random source (mulberry32): the same city every time. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d_2b_79_f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** The pavements stand this high over the road (m). */
export const CURB = 0.15;

/**
 * The grid. Streets run along x, one every `pz` metres away from us, the first one under our window (our facade is its north side at z = 0);
 * avenues run along z, away from us, one every `px` metres, one of them (x = `av0`) down the middle of the view. `street` and `avenue` are
 * the full widths between the facades, `walk` each pavement's width.
 */
export const GRID = { pz: 84, street: 24, px: 150, avenue: 32, av0: -36, walk: 5, rows: 50, cols: 13 } as const;

/** The middle line (z) of street `j` (0: ours) and the middle line (x) of avenue `i` (0: the one the window looks down). */
export const streetZ = (j: number): number => -GRID.street / 2 - j * GRID.pz;
export const avenueX = (i: number): number => GRID.av0 + i * GRID.px;

/** A rectangle on the ground (x0 < x1, z0 < z1). */
export interface Rect {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

/** The block between streets j and j + 1 and avenues i and i + 1, to its facades' lines. */
export function blockRect(i: number, j: number): Rect {
  return {
    x0: avenueX(i) + GRID.avenue / 2,
    x1: avenueX(i + 1) - GRID.avenue / 2,
    z0: streetZ(j + 1) + GRID.street / 2,
    z1: streetZ(j) - GRID.street / 2,
  };
}

/** Where the downtown's towers crowd: their middle and spread (m). Two cores, the main one straight down the avenue. */
const CORES = [
  { x: -300, z: -3000, r: 650, k: 1 },
  { x: 900, z: -3550, r: 500, k: 0.75 },
] as const;

/** How downtown a point is (0 out in the city, 1 in the core's middle). */
export function downtown(x: number, z: number): number {
  let v = 0;
  for (const c of CORES) {
    v = Math.max(v, c.k * Math.exp(-((x - c.x) ** 2 + (z - c.z) ** 2) / (c.r * c.r)));
  }
  return v;
}

/** The blocks that are a park (trees on a lawn), by their (i, j). */
export const PARKS = [
  [0, 2],
  [-3, 6],
  [2, 9],
] as const;
