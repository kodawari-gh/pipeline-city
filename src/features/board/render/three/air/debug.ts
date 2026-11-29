// A picture of what the air's plan holds, for the developer (`window.__air.debug = true` in a dev build): the case's air as a white box, each body as
// a box (red: a wall, orange: air passes some of it), each fan as a ring on its plane (green blows in, cyan draws out, yellow runs inside) with a stick
// along its flow, each opening as a blue ring. The fastest cells' arrows show the flow itself.
import { BufferGeometry, Float32BufferAttribute, LineBasicMaterial, LineSegments } from 'three';
import type { AirSim } from './build';
import type { AirPlan, PlanFan, PlanVent } from './plan';
import * as gridMod from './grid';

const SEG = 20;

/** The two axes of the plane that stands across each axis. */
const PLANE = [
  [1, 2],
  [0, 2],
  [0, 1],
] as const;
const planeOf = (axis: number): readonly [0 | 1 | 2, 0 | 1 | 2] => PLANE[axis] ?? PLANE[2];

/** The points of the lines, one list per colour. */
const pens = () => ({
  white: [] as number[],
  red: [] as number[],
  orange: [] as number[],
  green: [] as number[],
  cyan: [] as number[],
  yellow: [] as number[],
  blue: [] as number[],
  grey: [] as number[],
});
type Pens = ReturnType<typeof pens>;

function boxLines(out: number[], min: gridMod.V3, max: gridMod.V3): void {
  const c = (i: number): gridMod.V3 => [i & 1 ? max[0] : min[0], i & 2 ? max[1] : min[1], i & 4 ? max[2] : min[2]];
  for (let i = 0; i < 8; i++) {
    for (let a = 0; a < 3; a++) {
      if (!(i & (1 << a))) {
        out.push(...c(i), ...c(i | (1 << a)));
      }
    }
  }
}

function ringLines(out: number[], { at, axis, r }: { at: gridMod.V3; axis: number; r: number }): void {
  const [u, v] = planeOf(axis);
  for (let i = 0; i < SEG; i++) {
    const a = (i / SEG) * Math.PI * 2,
      b = ((i + 1) / SEG) * Math.PI * 2,
      p: gridMod.V3 = [...at],
      q: gridMod.V3 = [...at];
    p[u] = at[u] + Math.cos(a) * r;
    p[v] = at[v] + Math.sin(a) * r;
    q[u] = at[u] + Math.cos(b) * r;
    q[v] = at[v] + Math.sin(b) * r;
    out.push(...p, ...q);
  }
}

/** A point of a wall of the case, moved onto the wall's plane. */
function onWall(plan: AirPlan, wall: number, centre: gridMod.V3): gridMod.V3 {
  const axis = gridMod.wallAxis(wall),
    at: gridMod.V3 = [...centre];
  at[axis] = (wall & 1) === 1 ? plan.max[axis] : plan.min[axis];
  return at;
}

function fanLines(out: Pens, plan: AirPlan, f: PlanFan): void {
  if (f.kind !== 'wall') {
    ringLines(out.yellow, { at: f.at, axis: f.axis, r: f.r });
    const tip: gridMod.V3 = [...f.at];
    tip[f.axis] += f.dir * 900;
    out.yellow.push(...f.at, ...tip);
    return;
  }
  const axis = gridMod.wallAxis(f.wall),
    hi = (f.wall & 1) === 1,
    at = onWall(plan, f.wall, f.centre),
    pen = f.into ? out.green : out.cyan;
  ringLines(pen, { at, axis, r: f.r });
  const tip: gridMod.V3 = [...at];
  tip[axis] += (hi ? -1 : 1) * (f.into ? 1 : -1) * 900;
  pen.push(...at, ...tip);
}

function ventLines(out: number[], plan: AirPlan, v: PlanVent): void {
  const axis = v.wall >> 1,
    at = onWall(plan, v.wall, v.centre);
  if ('r' in v.shape) {
    ringLines(out, { at, axis, r: v.shape.r });
    return;
  }
  const lo: gridMod.V3 = [...at],
    up: gridMod.V3 = [...at],
    [u, w] = planeOf(axis);
  lo[u] = at[u] - v.shape.hw;
  lo[w] = at[w] - v.shape.hh;
  up[u] = at[u] + v.shape.hw;
  up[w] = at[w] + v.shape.hh;
  boxLines(out, lo, up);
}

/** The fastest cells' arrows. */
function arrowLines(out: number[], sim: AirSim): void {
  const g = sim.grid,
    { u } = sim.field,
    top: [number, number][] = [];
  const at = (i: number): number => u[i] ?? 0;
  for (let c = 0; c < g.cells; c += 5) {
    top.push([c, Math.hypot(at(3 * c), at(3 * c + 1), at(3 * c + 2))]);
  }
  const c0: gridMod.V3 = [0, 0, 0];
  for (const [c, m] of top) {
    if (m < 800) {
      continue;
    }
    g.centre(c, c0);
    const k = 700 / m;
    out.push(...c0, c0[0] + at(3 * c) * k, c0[1] + at(3 * c + 1) * k, c0[2] + at(3 * c + 2) * k);
  }
}

function mesh(pts: number[], color: number): LineSegments {
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pts, 3));
  const l = new LineSegments(
    g,
    new LineBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.9, toneMapped: false }),
  );
  l.frustumCulled = false;
  l.renderOrder = 1100;
  return l;
}

/** The lines of a plan: a mesh per colour. */
export function planLines(plan: AirPlan, sim?: AirSim): LineSegments[] {
  const out = pens();
  boxLines(out.white, plan.min, plan.max);
  for (const b of plan.boxes) {
    boxLines(b.k[0] < 0.12 && b.k[1] < 0.12 && b.k[2] < 0.12 ? out.red : out.orange, b.min, b.max);
  }
  for (const f of plan.fans) {
    fanLines(out, plan, f);
  }
  for (const v of plan.vents) {
    ventLines(out.blue, plan, v);
  }
  if (sim) {
    arrowLines(out.grey, sim);
  }
  return [
    mesh(out.white, 0xff_ff_ff),
    mesh(out.red, 0xff_33_44),
    mesh(out.orange, 0xff_a0_30),
    mesh(out.green, 0x40_ff_70),
    mesh(out.cyan, 0x40_e0_ff),
    mesh(out.yellow, 0xff_e0_40),
    mesh(out.blue, 0x50_80_ff),
    mesh(out.grey, 0x90_90_a0),
  ];
}
