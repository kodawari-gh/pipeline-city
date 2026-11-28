// The street's things of the city (`plan.ts`): the trees, the lamps, the parked cars and the lanes. Pure: the sizes and the places.
import { GRID, PARKS, avenueX, blockRect, rng, streetZ } from './plangrid';

export type TreeKind = 'plane' | 'lime' | 'shrub';
export interface Tree {
  x: number;
  z: number;
  kind: TreeKind;
  h: number;
  seed: number;
}
/** A lamp's place and turn: its arm reaches along (cos rot, -sin rot) over the road. */
export interface Lamp {
  x: number;
  z: number;
  rot: number;
}
/** A parked car: its middle, its turn about y, its length, its paint (`CAR_COLOURS`). */
export interface Car {
  x: number;
  z: number;
  rot: number;
  len: number;
  colour: number;
  seed: number;
}

/** The paint colours of the cars: silvers, charcoals and muted cool tones (art-style v3: no red, no yellow in the view out; LPC11). */
export const CAR_COLOURS = [
  0xb9_bd_c3, 0x1c_26_33, 0x4e_53_60, 0xe9_e7_e2, 0x2e_4a_3b, 0x17_19_1c, 0x4c_6c_8e, 0x8c_8f_93, 0x3a_4a_5c,
] as const;

/** How far from the window the street's detail reaches (m): the trees, the lamps, the cars, the road's paint. */
export const DETAIL = 520;
const nearby = (x: number, z: number): boolean => Math.hypot(x - GRID.av0, z * 0.7) < DETAIL;

/** The trees being planted: the city's random source and what stands so far. */
interface Planting {
  r: () => number;
  out: Tree[];
}

/** Adds a tree; its seed is drawn after its other draws. */
const add = ({ r, out }: Planting, tree: Omit<Tree, 'seed'>): void => {
  out.push({ ...tree, seed: Math.floor(r() * 1e6) });
};

/** How far in from the facades a pavement's trees stand. */
const TREE_KERB = GRID.walk - 1.2;

/** A row of planes down one pavement of an avenue, in the block between streets j and j + 1. */
function avenueRow(p: Planting, x: number, j: number): void {
  const { r } = p,
    z1 = streetZ(j) - GRID.street / 2,
    z0 = streetZ(j + 1) + GRID.street / 2;
  for (let z = z1 - 6; z > z0 + 4; z -= 9 + r() * 3) {
    if (nearby(x, z) && r() < 0.85) {
      add(p, { x: x + (r() - 0.5) * 0.4, z, kind: 'plane', h: 9 + r() * 4 });
    }
  }
}

function avenueTrees(p: Planting): void {
  for (let i = -3; i <= 3; i++) {
    for (const side of [-1, 1]) {
      const x = avenueX(i) + side * (GRID.avenue / 2 - TREE_KERB);
      for (let j = 0; j < GRID.rows; j++) {
        avenueRow(p, x, j);
      }
    }
  }
}

/** A row of limes along one pavement of a street, in the block between avenues i and i + 1. */
function streetRow(p: Planting, z: number, i: number): void {
  const { r } = p,
    x0 = avenueX(i) + GRID.avenue / 2,
    x1 = avenueX(i + 1) - GRID.avenue / 2;
  for (let x = x0 + 6; x < x1 - 4; x += 10 + r() * 4) {
    if (nearby(x, z) && r() < 0.7) {
      add(p, { x, z: z + (r() - 0.5) * 0.4, kind: 'lime', h: 7.5 + r() * 3 });
    }
  }
}

function streetTrees(p: Planting): void {
  for (let j = 1; j < GRID.rows; j++) {
    for (const side of [-1, 1]) {
      const z = streetZ(j) + side * (GRID.street / 2 - TREE_KERB);
      for (let i = -4; i < 4; i++) {
        streetRow(p, z, i);
      }
    }
  }
}

function parkKind(r: () => number): TreeKind {
  if (r() < 0.2) {
    return 'shrub';
  }
  return r() < 0.6 ? 'plane' : 'lime';
}

function parkTrees(p: Planting): void {
  const { r } = p;
  for (const [i, j] of PARKS) {
    const b = blockRect(i, j);
    for (let n = 0; n < 70; n++) {
      const x = b.x0 + 5 + r() * (b.x1 - b.x0 - 10),
        z = b.z0 + 5 + r() * (b.z1 - b.z0 - 10);
      add(p, { x, z, kind: parkKind(r), h: r() < 0.2 ? 1.5 + r() : 9 + r() * 7 });
    }
  }
}

/** The street trees: rows on the avenues' pavements and the streets', and the parks' trees on their lawns. */
export function trees(): Tree[] {
  const p: Planting = { r: rng(23), out: [] };
  avenueTrees(p);
  streetTrees(p);
  parkTrees(p);
  return p.out;
}

/** The street lamps: along both kerbs of the near avenues and streets, their arms over the road. */
export function lamps(): Lamp[] {
  const out: Lamp[] = [],
    kerb = GRID.walk - 0.5;
  for (let i = -2; i <= 2; i++) {
    for (const side of [-1, 1]) {
      const x = avenueX(i) + side * (GRID.avenue / 2 - kerb);
      for (let z = -30; z > -DETAIL * 1.4; z -= 28) {
        if (nearby(x, z) && !onCrossing(x, z)) {
          out.push({ x, z, rot: side > 0 ? Math.PI : 0 });
        }
      }
    }
  }
  for (let j = 0; j < 6; j++) {
    for (const side of [-1, 1]) {
      if (j === 0 && side > 0) {
        continue;
      }
      const z = streetZ(j) + side * (GRID.street / 2 - kerb);
      for (let x = -460; x < 400; x += 30) {
        if (nearby(x, z) && !onCrossing(x, z)) {
          out.push({ x, z, rot: side > 0 ? Math.PI / 2 : -Math.PI / 2 });
        }
      }
    }
  }
  return out;
}

/** Is a point in a crossing: where an avenue and a street meet, out to their pavements? */
export function onCrossing(x: number, z: number): boolean {
  const i = Math.round((x - GRID.av0) / GRID.px),
    j = Math.round((-z - GRID.street / 2) / GRID.pz);
  return Math.abs(x - avenueX(i)) < GRID.avenue / 2 + 1 && Math.abs(z - streetZ(j)) < GRID.street / 2 + 1;
}

/**
 * The lanes across a road, as distances from its middle line (m). An avenue: two travel lanes each way, the dashed line between them, the
 * solid line along the parking lane by each kerb. A street: one travel lane each way and a parking lane by each kerb. Traffic keeps right:
 * away from us (-z) on an avenue's east side, east (+x) on a street's side toward us.
 */
export const LANES = {
  avenue: { travel: [2, 5.6], dash: 3.8, edge: 7.5, park: 9.7 },
  street: { travel: [2], park: 5.8 },
} as const;

/** A car's turn about y (its front at +x in its own frame) as it heads along (dx, dz). */
export const heading = (dx: number, dz: number): number => Math.atan2(-dz, dx);

/** Parks a car at (x, z) facing (dx, dz), unless it is far off or it would reach into a crossing. */
function park({ r, out }: { r: () => number; out: Car[] }, at: { x: number; z: number; dx: number; dz: number }): void {
  const { x, z, dx, dz } = at,
    len = 4.1 + r() * 0.6,
    hx = dx * (len / 2 + 0.5),
    hz = dz * (len / 2 + 0.5);
  if (!nearby(x, z) || onCrossing(x + hx, z + hz) || onCrossing(x - hx, z - hz)) {
    return;
  }
  out.push({
    x,
    z,
    rot: heading(dx, dz),
    len,
    colour: Math.floor(r() * CAR_COLOURS.length),
    seed: Math.floor(r() * 1e6),
  });
}

/** The parked cars: in the parking lanes by the kerbs of the near avenues and streets, facing the traffic's way, clear of the crossings. */
export function parked(): Car[] {
  const r = rng(37),
    out: Car[] = [];
  for (let i = -2; i <= 2; i++) {
    for (const side of [-1, 1]) {
      for (let z = -6 - r() * 8; z > -DETAIL * 1.4; z -= 5.4 + r() * 5) {
        if (r() < 0.62) {
          park({ r, out }, { x: avenueX(i) + side * LANES.avenue.park, z, dx: 0, dz: -side });
        }
      }
    }
  }
  for (let j = 0; j < 6; j++) {
    for (const side of [-1, 1]) {
      for (let x = -480 + r() * 10; x < 420; x += 5.4 + r() * 6) {
        if (r() < 0.55) {
          park({ r, out }, { x, z: streetZ(j) + side * LANES.street.park, dx: side, dz: 0 });
        }
      }
    }
  }
  return out;
}
