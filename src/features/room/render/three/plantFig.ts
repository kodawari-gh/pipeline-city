// The fiddle-leaf fig on the floor (`plants3d.ts`).
import { CatmullRomCurve3, Group, IcosahedronGeometry, Mesh, Vector3 } from 'three';
import type * as threeTypes from 'three';
import { SEG, place } from '@/core/render/three/geometry';
import { taperTube } from '@/core/render/three/loft';
import { mat } from '@/core/render/three/materials';
import type { V3 } from '@/core/render/three/rope';
import { floorShadow } from './furniture/shapes';
import { BARK, STEM } from './palette';
import { UP, rnd, turn } from './plantKit';
import { aimed, leafBlade, leafMats, leafTex } from './plantLeaves';
import { figPot } from './plantPots';

/** The trunk and its two branches, from the soil at (x, top, z): tapered, a little crooked. */
function figStems(x: number, top: number, z: number): [V3[], V3[], V3[]] {
  return [
    [
      [x, top, z],
      [x + 180, top + 6000, z + 120],
      [x + 520, top + 12_000, z + 320],
      [x + 380, top + 17_800, z + 160],
    ],
    [
      [x + 300, top + 8800, z + 180],
      [x + 1300, top + 11_200, z + 900],
      [x + 2500, top + 13_600, z + 1600],
    ],
    [
      [x + 470, top + 12_400, z + 270],
      [x + 250, top + 14_400, z - 900],
      [x - 150, top + 16_400, z - 2100],
    ],
  ];
}

/** What every leaf of the fig is built with; `n` counts the leaves round the stems. */
interface Foliage {
  g: Group;
  leaves: threeTypes.Material[];
  shapes: threeTypes.BufferGeometry[];
  stalk: threeTypes.Material;
  bark: threeTypes.Material;
  knob: threeTypes.BufferGeometry;
  n: number;
}

function foliage(g: Group, bark: threeTypes.Material): Foliage {
  const tex = leafTex('#3f6e34', '#a9c98a', {
    veins: 9,
    extra: (c, w, h) => {
      // the fig's gloss: a few broad pale smears
      for (let k = 0; k < 6; k++) {
        c.fillStyle = 'rgba(255,255,255,0.05)';
        c.beginPath();
        c.ellipse(w * (0.25 + rnd() * 0.5), h * rnd(), w * 0.25, h * 0.08, 0, 0, Math.PI * 2);
        c.fill();
      }
    },
  });
  const leaves = leafMats(tex, 0.36),
    stalk = mat(STEM, { roughness: 0.6 }),
    knob = new IcosahedronGeometry(1, SEG.nodeDetail);
  const shapes = [0, 1, 2, 3].map((k) =>
    leafBlade('fig', [1, 0.62], { fold: 0.2 + k * 0.04, curl: 0.06 + k * 0.04, wave: 0.3 + k * 0.12, nu: SEG.figLong }),
  );
  return { g, leaves, shapes, stalk, bark, knob, n: 0 };
}

/** One leaf off the stem at `p`, `rise` (0 low, 1 top) up it, about `size` long. */
function figLeaf(f: Foliage, p: Vector3, { rise, size }: { rise: number; size: number }): void {
  const az = f.n * 2.4,
    out = new Vector3(Math.cos(az), 0, Math.sin(az));
  // away from the wall at its back: the west wall is close
  if (out.x < 0) {
    out.x *= 0.35;
  }
  out.normalize();
  // the petiole: out of a small swollen node, arching out and up, thinning to the blade
  const stalkEnd = p
      .clone()
      .addScaledVector(out, 420)
      .addScaledVector(UP, 260 + 200 * rise),
    bend = p
      .clone()
      .addScaledVector(out, 260)
      .addScaledVector(UP, 60 + 90 * rise);
  const path = [p, bend, stalkEnd].map((q) => [q.x, q.y, q.z] as V3);
  const petiole = taperTube(path, { r0: 58, r1: 26 }, { sides: SEG.branch });
  f.g.add(place(new Mesh(petiole, f.stalk)));
  const node = place(new Mesh(f.knob, f.bark));
  node.position.copy(p);
  node.scale.setScalar(95);
  f.g.add(node);
  const len = size * (1.1 - 0.35 * rise) * (0.9 + rnd() * 0.2),
    el = -0.25 + 1.1 * rise + (rnd() - 0.5) * 0.3;
  const dir = out.clone().multiplyScalar(Math.cos(el)).addScaledVector(UP, Math.sin(el));
  const geo = turn(f.shapes, f.n).clone().scale(len, len, len);
  const face = UP.clone().addScaledVector(out, 0.35),
    roll = (rnd() - 0.5) * 0.7;
  f.g.add(aimed(geo, turn(f.leaves, f.n), { at: stalkEnd, dir, face, roll }));
}

/** `count` leaves along a stem, from `from` (a share of its length) to its end. */
function leavesAlong(
  f: Foliage,
  pts: V3[],
  { from, count, size }: { from: number; count: number; size: number },
): void {
  const curve = new CatmullRomCurve3(pts.map((p) => new Vector3(...p)));
  for (let i = 0; i < count; i++, f.n++) {
    const t = from + (1 - from) * (i / Math.max(1, count - 1));
    figLeaf(f, curve.getPointAt(Math.min(1, t)), { rise: t * t, size });
  }
}

/** A fiddle-leaf fig in a ribbed stoneware pot on its saucer, standing on the floor at (x, z): a tapered trunk, two branches, big glossy leaves. */
export function floorPlant(x: number, z: number): Group {
  const g = new Group();
  // (its baked occlusion, 8 cm out: the inner leaves under the outer ones, the stems among them; `vertexao.ts`)
  g.userData['ao'] = 1500;
  const top = figPot(g, x, z);
  const bark = mat(BARK, { roughness: 0.85 });
  const [trunk, fork, limb] = figStems(x, top, z);
  const trunkTube = taperTube(trunk, { r0: 280, r1: 90 }, { sides: SEG.trunk });
  g.add(place(new Mesh(trunkTube, bark)));
  for (const b of [fork, limb]) {
    const tube = taperTube(b, { r0: 150, r1: 60 }, { sides: SEG.branch });
    g.add(place(new Mesh(tube, bark)));
  }
  // the leaves: on short thick petioles round each stem by the golden angle, the low ones big and drooping, the top ones small and upright
  const f = foliage(g, bark);
  leavesAlong(f, trunk, { from: 0.38, count: 13, size: 5600 });
  leavesAlong(f, fork, { from: 0.3, count: 6, size: 5000 });
  leavesAlong(f, limb, { from: 0.3, count: 6, size: 5000 });
  g.add(floorShadow([x, z], [7600, 7600], { k: 0.8 }));
  return g;
}
