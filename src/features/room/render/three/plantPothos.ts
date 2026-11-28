// The pothos trailing off the shelves (`plants3d.ts`).
import { CatmullRomCurve3, Group, Mesh, Vector3 } from 'three';
import type * as threeTypes from 'three';
import { SEG, place, post, rod } from '@/core/render/three/geometry';
import { taperTube } from '@/core/render/three/loft';
import { mat } from '@/core/render/three/materials';
import type { V3 } from '@/core/render/three/rope';
import { STEM } from './palette';
import { UP, rnd, turn } from './plantKit';
import { aimed, leafBlade, leafMats, leafTex, sharedLeaf } from './plantLeaves';
import { lathePot, perRoom, soil, stoneware } from './plantPots';

/** The marbling: soft cream streaks, broad and faint. */
function marble(c: CanvasRenderingContext2D, w: number, h: number): void {
  for (let k = 0; k < 14; k++) {
    const x = w * (0.2 + rnd() * 0.6),
      y = h * rnd();
    c.strokeStyle = `rgba(226,214,140,${(0.35 + rnd() * 0.35) * 0.3})`;
    c.lineWidth = (2 + rnd() * 5) * 2.5;
    c.beginPath();
    c.moveTo(x, y);
    c.quadraticCurveTo(
      x + (rnd() - 0.5) * 30,
      y - 20,
      x + (x < w / 2 ? -1 : 1) * (10 + rnd() * 30),
      y - 40 - rnd() * 30,
    );
    c.stroke();
  }
}

let pothosTex: ReturnType<typeof leafTex> | null = null;
/** Golden pothos: heart leaves, green marbled with a soft cream along the veins (broad and faint: a streak, not a line). */
const pothosLeaves = perRoom(() =>
  leafMats((pothosTex ??= sharedLeaf(leafTex('#4c8a3a', '#9cc77c', { veins: 6, extra: marble }))), 0.45),
);

interface Vine {
  dz: number;
  len: number;
}

/** What every part of one pothos is built with; (x, y, z) is the pot's base (y 2D down), `edge` the x its vines trail over. */
interface Pothos {
  g: Group;
  at: V3;
  edge: number;
  leaves: threeTypes.Material[];
  stem: threeTypes.Material;
  heart: threeTypes.BufferGeometry[];
}

/** A tuft out of the pot: leaves on long petioles arching up and out, to the room and the sides, none back into the wall behind it (-x). */
function tuft({ g, at: [x, y, z], leaves, stem, heart }: Pothos): void {
  for (let k = 0; k < 11; k++) {
    const a = 0.6 * ((k * 2.4) % (2 * Math.PI)) - 0.6 * Math.PI,
      out = new Vector3(Math.cos(a), 0, Math.sin(a)),
      base = new Vector3(x, -y + 1600, z).addScaledVector(out, 200);
    const tip = base
      .clone()
      .addScaledVector(out, 500 + (k % 3) * 160)
      .addScaledVector(UP, 700 + (k % 4) * 250);
    g.add(rod({ a: [base.x, base.y, base.z], b: [tip.x, tip.y, tip.z], r: 28, sides: SEG.stalk }, stem));
    const dir = out
        .clone()
        .multiplyScalar(0.8)
        .addScaledVector(UP, 0.35 - (k % 3) * 0.2),
      s = 1400 + rnd() * 400;
    const geo = turn(heart, k).clone().scale(s, s, s),
      roll = (rnd() - 0.5) * 0.6;
    g.add(aimed(geo, turn(leaves, k), { at: tip, dir, face: UP, roll }));
  }
}

/** The `i`th vine: over the edge and down, a leaf at each node on alternate sides, smaller toward the end. */
function vine({ g, at: [x, y, z], edge, leaves, stem, heart }: Pothos, v: Vine, i: number): void {
  const sway = (rnd() - 0.5) * 1600,
    pts: V3[] = [
      [x + 500, -y + 1700, z + v.dz * 0.3],
      [edge + 120, -y + 380, z + v.dz * 0.8],
      [edge + 260, -y - v.len * 0.45, z + v.dz + sway * 0.5],
      [edge + 320, -y - v.len, z + v.dz + sway],
    ];
  const curve = new CatmullRomCurve3(pts.map((p) => new Vector3(...p)));
  const tube = taperTube(pts, { r0: 34, r1: 18 }, { sides: SEG.stalk });
  g.add(place(new Mesh(tube, stem)));
  for (let t = 0.1, k = 0; t < 0.98; t += 0.075, k++) {
    const p = curve.getPointAt(t),
      tan = curve.getTangentAt(t),
      side = k % 2 ? 1 : -1;
    // a node's leaf: off a short petiole to one side, hanging tip down, its face to the room
    const across = new Vector3(0, 0, side),
      stalkEnd = p
        .clone()
        .addScaledVector(across, 260)
        .addScaledVector(new Vector3(1, 0, 0), 120);
    g.add(rod({ a: [p.x, p.y, p.z], b: [stalkEnd.x, stalkEnd.y, stalkEnd.z], r: 20, sides: SEG.stem }, stem));
    const dir = tan.clone().multiplyScalar(0.7).addScaledVector(across, 0.55).addScaledVector(UP, -0.25),
      s = (1250 - t * 450) * (0.9 + rnd() * 0.2);
    const geo = turn(heart, k + i)
        .clone()
        .scale(s, s, s),
      roll = (rnd() - 0.5) * 0.5;
    g.add(aimed(geo, turn(leaves, k + i), { at: stalkEnd, dir, face: new Vector3(1, 0.4, 0), roll }));
  }
}

/** A pothos in a small pot standing at (x, y, z) (y its base, 2D down), its vines trailing over an edge at x `edge` and down toward the room (+x). */
export function pothos(at: V3, { edge, vines }: { edge: number; vines: readonly Vine[] }): Group {
  const [x, y, z] = at;
  const g = new Group(),
    leaves = pothosLeaves(),
    stem = mat(STEM, { roughness: 0.6 });
  // (its baked occlusion, 6 cm out: the tuft's inner leaves, the vines against the shelf's edge)
  g.userData['ao'] = 1120;
  const profile = [
    [0, 0],
    [760, 0],
    [820, 80],
    [900, 1500],
    [990, 1620],
    [1000, 1720],
    [930, 1720],
    [900, 1600],
  ] as const;
  g.add(lathePot(at, profile, { m: stoneware() }));
  g.add(post({ x, y: y - 1560, z, r: 905, h: 40, sides: SEG.disc }, soil()));
  const heart = [0, 1, 2].map((k) =>
    leafBlade('heart', [1, 0.78], { fold: 0.18 + k * 0.08, curl: 0.1 + k * 0.05, wave: 0.2 }),
  );
  const plant: Pothos = { g, at, edge, leaves, stem, heart };
  tuft(plant);
  for (const [i, v] of vines.entries()) {
    vine(plant, v, i);
  }
  return g;
}
