// The streets' ground and what stands on it (`plan.ts` gives the places): the asphalt under the whole grid, each block's pavement round it,
// the parks' lawns and paths, the road's paint near the window (`roadpaint.ts`), the tree pits, the street lamps with their arms over the road,
// the traffic lights at the near crossings (their lamps lit by the traffic's clock, `Signals`), and the stone sill under our own window. All on
// the kit's materials, merged by `view.ts`.
import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  Vector3,
} from 'three';
import { LOW_FURNITURE_M } from './detail';
import type * as detailTypes from './detail';
import type { Kit } from './kit';
import { block } from './parts';
import { CURB, DETAIL, GRID, PARKS, avenueX, blockRect, lamps, streetZ, toOutside } from './plan';
import type * as planTypes from './plan';
import { PAINT, roadPaint } from './roadpaint';
import { lightAt } from './routes';
import type * as routesTypes from './routes';
import { WALL_T, WINDOW } from '../roomplan';
import { SEG } from '@/core/render/three/geometry';

/** How far the grid's ground reaches each way (m). */
const REACH_X = 2400,
  REACH_Z = 4600;

/** A modern street lamp: a tapered steel pole, an arm out over the road, a flat head with its glowing lens. Returns where its light is. */
function lamp(g: Group, l: planTypes.Lamp, k: Kit): Vector3 {
  const lg = new Group(),
    pole = new Mesh(new CylinderGeometry(0.07, 0.12, 8.2, SEG.rod), k.post);
  pole.position.y = CURB + 4.1;
  lg.add(pole, block(k.post, [-0.06, CURB + 7.95, -0.05, 2.3, CURB + 8.05, 0.05]));
  lg.add(
    block(k.post, [1.7, CURB + 7.86, -0.2, 2.6, CURB + 8.02, 0.2]),
    block(k.lantern, [1.75, CURB + 7.84, -0.16, 2.55, CURB + 7.87, 0.16]),
  );
  lg.position.set(l.x, 0, l.z);
  lg.rotation.y = l.rot;
  g.add(lg);
  return new Vector3(l.x + Math.cos(l.rot) * 2.15, CURB + 7.6, l.z - Math.sin(l.rot) * 2.15);
}

/** A signal head's lamp: where it is, the way it faces (z), its crossing, and which it is (0 red, 1 amber, 2 green). */
export interface SignalLamp {
  x: number;
  y: number;
  z: number;
  face: number;
  i: number;
  j: number;
  n: number;
}

/** Where a traffic light stands, which way it turns and faces, and its crossing. */
type SignalPost = Pick<SignalLamp, 'x' | 'z' | 'face' | 'i' | 'j'> & { rot: number };

/**
 * A traffic light on a crossing's corner: its pole, the arm over the road, the head; its lamps face `face` (z) toward the traffic it stops.
 * Returns its lamps.
 */
function signal(g: Group, k: Kit, { x, z, rot, face, i, j }: SignalPost): SignalLamp[] {
  const s = new Group(),
    pole = new Mesh(new CylinderGeometry(0.1, 0.12, 6, SEG.rod), k.iron),
    hx = 9.2;
  pole.position.y = CURB + 3;
  s.add(
    pole,
    block(k.iron, [0, CURB + 5.8, -0.06, hx + 0.6, CURB + 5.92, 0.06]),
    block(k.trim, [hx - 0.2, CURB + 4.7, -0.2, hx + 0.2, CURB + 5.8, 0.2]),
  );
  s.position.set(x, 0, z);
  s.rotation.y = rot;
  g.add(s);
  return [0, 1, 2].map((n) => ({
    x: x + Math.cos(rot) * hx,
    y: CURB + 5.55 - n * 0.33,
    z: z + face * 0.21,
    face,
    i,
    j,
    n,
  }));
}

/** The colours of a lit signal lamp (red, amber, green) and of a dark one. */
const LIT = [
  new Color(1, 0.06, 0.03).multiplyScalar(7),
  new Color(1, 0.5, 0.05).multiplyScalar(6),
  new Color(0.1, 1, 0.55).multiplyScalar(5),
];
const DARK = new Color(0.025, 0.022, 0.02);
/** The lamp a light lights. */
const LAMP_OF: Record<routesTypes.Light, number> = { stop: 0, amber: 1, go: 2 };

/** The signal heads' lamps: one instanced mesh, each lamp lit by its crossing's light for the avenue. */
export class Signals {
  readonly mesh: InstancedMesh;
  private readonly lamps: readonly SignalLamp[];

  constructor(heads: readonly SignalLamp[]) {
    this.lamps = heads;
    this.mesh = new InstancedMesh(
      new BoxGeometry(0.24, 0.24, 0.04),
      new MeshBasicMaterial({ color: 0xff_ff_ff }),
      heads.length,
    );
    const o = new Object3D();
    for (const [k, l] of heads.entries()) {
      o.position.set(l.x, l.y, l.z);
      o.updateMatrix();
      this.mesh.setMatrixAt(k, o.matrix);
      this.mesh.setColorAt(k, DARK);
    }
    this.mesh.instanceColor?.setUsage(DynamicDrawUsage);
  }

  /** Light each lamp for the traffic's clock t (s). */
  update(t: number): void {
    for (const [k, l] of this.lamps.entries()) {
      const on = LAMP_OF[lightAt([l.i, l.j], t, true)];
      this.mesh.setColorAt(k, (on === l.n ? LIT[l.n] : undefined) ?? DARK);
    }
    const colours = this.mesh.instanceColor;
    if (colours) {
      colours.needsUpdate = true;
    }
  }
}

/** Whether a small piece of furniture stands at (x, z). */
type Keep = (x: number, z: number) => boolean;

/** A block of the grid, and how much of it is built. */
interface Block {
  detail: detailTypes.CityDetail;
  i: number;
  j: number;
}

/** Block (i, j)'s pavement out to the kerbs; a park's lawn inside its pavement, two paths crossing it. */
function blockGround(g: Group, k: Kit, { detail, i, j }: Block): void {
  const w = GRID.walk,
    b = blockRect(i, j),
    far = Math.hypot((b.x0 + b.x1) / 2, b.z1) > 1800;
  // (at Low the far pavement and the lawns take the paving's material: two draws fewer)
  g.add(block(far && detail !== 'low' ? k.kerb : k.paving, [b.x0 - w, 0, b.z0 - w, b.x1 + w, CURB, b.z1 + w]));
  if (detail === 'low' || !PARKS.some(([a, c]) => a === i && c === j)) {
    return;
  }
  g.add(block(k.grass, [b.x0 + 1, CURB, b.z0 + 1, b.x1 - 1, CURB + 0.08, b.z1 - 1]));
  const mx = (b.x0 + b.x1) / 2,
    mz = (b.z0 + b.z1) / 2;
  g.add(
    block(k.paving, [mx - 2, CURB + 0.08, b.z0 + 1, mx + 2, CURB + 0.1, b.z1 - 1]),
    block(k.paving, [b.x0 + 1, CURB + 0.08, mz - 2, b.x1 - 1, CURB + 0.1, mz + 2]),
  );
}

/** The asphalt under the whole grid, the blocks on it, and our own pavement under the window. */
function ground(g: Group, k: Kit, detail: detailTypes.CityDetail): void {
  g.add(block(k.asphalt, [-REACH_X, -0.05, -REACH_Z, REACH_X, 0, 2]));
  for (let j = 0; j < GRID.rows; j++) {
    for (let i = -GRID.cols; i < GRID.cols; i++) {
      blockGround(g, k, { detail, i, j });
    }
  }
  // the avenues' roads run on through our pavement, behind our facade
  const w = GRID.walk,
    road = GRID.avenue / 2 - w;
  for (let i = -GRID.cols; i <= GRID.cols; i++) {
    const x0 = i === -GRID.cols ? -REACH_X : avenueX(i - 1) + road,
      x1 = avenueX(i) - road;
    g.add(block(k.paving, [x0, 0, -w, x1, CURB, 2]));
  }
  g.add(block(k.paving, [avenueX(GRID.cols) + road, 0, -w, REACH_X, CURB, 2]));
}

/** The drains by the kerbs. */
function drains(g: Group, k: Kit, keep: Keep): void {
  const road = GRID.avenue / 2 - GRID.walk;
  for (let i = -2; i <= 2; i++) {
    for (let z = -30; z > -DETAIL; z -= 37) {
      for (const s of [-1, 1]) {
        const x = avenueX(i) + s * (road - 0.25);
        if (keep(x, z + 0.3)) {
          g.add(block(k.iron, [x - 0.25, 0, z, x + 0.25, PAINT * 2, z + 0.6]));
        }
      }
    }
  }
}

/** The street trees' pits: a square of soil in the paving, an iron grille round it. */
function treePits(g: Group, k: Kit, { ts, keep }: { ts: readonly planTypes.Tree[]; keep: Keep }): void {
  for (const t of ts) {
    if (t.kind === 'shrub' || !keep(t.x, t.z)) {
      continue;
    }
    g.add(block(k.soil, [t.x - 0.7, CURB - 0.02, t.z - 0.7, t.x + 0.7, CURB + 0.004, t.z + 0.7]));
    for (const [a, b, c, d] of [
      [-0.8, -0.8, 0.8, -0.7],
      [-0.8, 0.7, 0.8, 0.8],
      [-0.8, -0.7, -0.7, 0.7],
      [0.7, -0.7, 0.8, 0.7],
    ] as const) {
      g.add(block(k.iron, [t.x + a, CURB - 0.02, t.z + b, t.x + c, CURB + 0.012, t.z + d]));
    }
  }
}

/** The traffic lights at the near crossings of the avenue we look down: on the far corner of each way in, over its lanes. */
function trafficLights(g: Group, k: Kit): SignalLamp[] {
  const signals: SignalLamp[] = [];
  for (let j = 0; j < 4; j++) {
    for (const i of [0, 1, -1]) {
      const x = avenueX(i),
        z = streetZ(j),
        near = { x: x + GRID.avenue / 2 - 1, z: z - GRID.street / 2 + 1, rot: Math.PI, face: 1, i, j },
        far = { x: x - GRID.avenue / 2 + 1, z: z + GRID.street / 2 - 1, rot: 0, face: -1, i, j };
      signals.push(...signal(g, k, near), ...signal(g, k, far));
    }
  }
  return signals;
}

/** The stone sill under our window. */
function sill(g: Group, k: Kit): void {
  const [wx0, sy] = toOutside(WINDOW.x, -(WINDOW.y + WINDOW.h), -WALL_T),
    [wx1] = toOutside(WINDOW.x + WINDOW.w, 0, 0);
  g.add(block(k.stone, [wx0 - 0.06, sy - 0.08, -0.12, wx1 + 0.06, sy - 0.005, 0.05]));
}

/** How much of the streets is built, and how much of their small furniture. */
interface StreetDetail {
  detail?: detailTypes.CityDetail;
  furniture?: detailTypes.CityDetail;
}

/** The streets' still things in one group (to merge), where the lamps' lights are, and the signal heads' lamps. */
export function street(
  k: Kit,
  ts: readonly planTypes.Tree[],
  { detail = 'high', furniture = detail }: StreetDetail = {},
): { group: Group; lights: Vector3[]; signals: SignalLamp[] } {
  const g = new Group();
  // (at Low the small furniture stands only near the window; a metre inside the limit, as a pit's grille lies off its tree's middle)
  const keep: Keep = (x, z) => furniture !== 'low' || Math.hypot(x, z) <= LOW_FURNITURE_M - 1;
  ground(g, k, detail);
  roadPaint(g, k);
  drains(g, k, keep);
  treePits(g, k, { ts, keep });
  const signals = trafficLights(g, k);
  sill(g, k);
  const lights = lamps().map((l) => lamp(g, l, k));
  return { group: g, lights, signals };
}
