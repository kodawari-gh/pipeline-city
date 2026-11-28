// What the air's particles run into: the parts' boxes stop them (they slide along a face), the case's walls hold them in but where air leaves.
import type { AirSim } from './build';
import { elem } from './elem';
import type { AirBox, AirGrid, V3 } from './grid';
import { BLOCK, EDGE } from './partConst';

const XYZ = [0, 1, 2] as const;
type Axis = (typeof XYZ)[number];

interface Side {
  axis: Axis;
  a1: Axis;
  a2: Axis;
  sgn: 1 | -1;
}

const FIRST_SIDE: Side = { axis: 0, a1: 1, a2: 2, sgn: -1 };
const SIDES: readonly Side[] = [
  FIRST_SIDE,
  { axis: 0, a1: 1, a2: 2, sgn: 1 },
  { axis: 1, a1: 2, a2: 0, sgn: -1 },
  { axis: 1, a1: 2, a2: 0, sgn: 1 },
  { axis: 2, a1: 0, a2: 1, sgn: -1 },
  { axis: 2, a1: 0, a2: 1, sgn: 1 },
];

/** The axis a wall (0..5 is -x, +x, -y, +y, -z, +z) is across, the two axes along it, and the sign of its outward normal. */
export function wallSide(wall: number): Readonly<Side> {
  return SIDES[wall] ?? FIRST_SIDE;
}

/** Is a point strictly inside a box? */
function within(b: AirBox, [x, y, z]: Readonly<V3>): boolean {
  return x > b.min[0] && x < b.max[0] && y > b.min[1] && y < b.max[1] && z > b.min[2] && z < b.max[2];
}

/** Does a box stop all air? */
const stops = (b: AirBox): boolean => b.k[0] < BLOCK && b.k[1] < BLOCK && b.k[2] < BLOCK;

/** Is a point inside a body that stops all air? */
export function inSolid(g: AirGrid, p: Readonly<V3>): boolean {
  const c = g.cellAt(p[0], p[1], p[2]);
  if (c < 0) {
    return true;
  }
  for (let n = elem(g.boxStart, c); n < elem(g.boxStart, c + 1); n++) {
    const b = g.boxes[elem(g.boxList, n)];
    if (b && stops(b) && within(b, p)) {
      return true;
    }
  }
  return false;
}

/** Is a point inside the case's air box? */
export function inside(g: AirGrid, [x, y, z]: Readonly<V3>): boolean {
  return x > g.min[0] && x < g.max[0] && y > g.min[1] && y < g.max[1] && z > g.min[2] && z < g.max[2];
}

/** How far a point is outside the case's air box, units (0 on or inside it). */
export function reach(g: AirGrid, [x, y, z]: Readonly<V3>): number {
  return Math.hypot(
    Math.max(g.min[0] - x, x - g.max[0], 0),
    Math.max(g.min[1] - y, y - g.max[1], 0),
    Math.max(g.min[2] - z, z - g.max[2], 0),
  );
}

/** Which way did a point inside a box come in from `o`? The axis it was outside of, the one it is least deep along (-1: it was outside of none). */
function entryAxis(b: AirBox, o: Readonly<V3>, p: Readonly<V3>): Axis | -1 {
  let axis: Axis | -1 = -1,
    depth = Infinity;
  for (const a of XYZ) {
    const below = o[a] <= b.min[a],
      above = o[a] >= b.max[a];
    if (!below && !above) {
      continue;
    }
    const d = below ? p[a] - b.min[a] : b.max[a] - p[a];
    if (d < depth) {
      depth = d;
      axis = a;
    }
  }
  return axis;
}

/** Put a point out of a box by its nearest face. */
function outByNearest(b: AirBox, p: V3): void {
  let best = Infinity,
    axis: Axis = 0,
    [face] = p;
  for (const a of XYZ) {
    const lo = p[a] - b.min[a],
      hi = b.max[a] - p[a];
    if (lo < best) {
      best = lo;
      axis = a;
      face = b.min[a] - 1;
    }
    if (hi < best) {
      best = hi;
      axis = a;
      face = b.max[a] + 1;
    }
  }
  p[axis] = face;
}

/** A point `p` that came from `o` and may be in a box: stop it at the face it ran into. */
function eject(b: AirBox, o: Readonly<V3>, p: V3): void {
  const axis = entryAxis(b, o, p);
  if (axis !== -1) {
    if (b.k[axis] < BLOCK) {
      p[axis] = o[axis] <= b.min[axis] ? b.min[axis] - 1 : b.max[axis] + 1;
    }
    return;
  }
  // it began inside (it was born there, or came through a face that lets air in): out of a wall by the nearest face
  if (stops(b)) {
    outByNearest(b, p);
  }
}

/** Put `p` out of each box of its cell that it is in. */
function ejectFrom(g: AirGrid, o: Readonly<V3>, p: V3): void {
  const c = g.cellAt(p[0], p[1], p[2]);
  if (c < 0) {
    return;
  }
  for (let n = elem(g.boxStart, c); n < elem(g.boxStart, c + 1); n++) {
    const b = g.boxes[elem(g.boxList, n)];
    if (b && within(b, p)) {
      eject(b, o, p);
    }
  }
}

/** Does air leave the case through `wall` at a point? */
function leaves(sim: AirSim, wall: number, p: Readonly<V3>): boolean {
  const c = sim.grid.cellAt(p[0], p[1], p[2]);
  return c >= 0 && sim.exits[c] === wall + 1;
}

/** The case's walls: stay in; where air leaves, go. Returns the wall the point left through, or -1. */
function walls(sim: AirSim, p: V3): number {
  const g = sim.grid;
  for (const a of XYZ) {
    const low = p[a] < g.min[a] + EDGE;
    if (!low && p[a] <= g.max[a] - EDGE) {
      continue;
    }
    p[a] = low ? g.min[a] + EDGE : g.max[a] - EDGE;
    const wall = low ? 2 * a : 2 * a + 1;
    if (leaves(sim, wall, p)) {
      return wall;
    }
  }
  return -1;
}

/**
 * Walls and parts, for a particle that moves from `o` to `p`: it slides along a face it ran into (`p` is changed). Returns the wall it left the case
 * through, or -1 while it stays.
 */
export function collide(sim: AirSim, o: Readonly<V3>, p: V3): number {
  const g = sim.grid;
  for (let pass = 0; pass < 2; pass++) {
    ejectFrom(g, o, p);
  }
  return walls(sim, p);
}
