// The street's trees (`plan.ts` places them): planes along the avenues, limes along the streets, planes, limes and shrubs in the parks.
// A tree is its trunk and limbs, tapered tubes in bark, and its crown: a soft lump of leaves round each limb's end, near the window with sprays
// of smaller lumps on it, dark in the creases between them (`grow.ts`, `lumps.ts`). The lumps take normals bent toward the crown's own, so a
// crown shades as one mass, darker inside and under. The shader (`leaf.ts`) breaks the mass up: clumps of leaves in their own greens, its
// outline bitten away leaf by leaf; the sun behind it shines through its edge, and the wind stirs them. The trees are two meshes per ring of
// detail, the bark and the leaves, each tree in turn round the window, so `sweep.ts` draws only the run of them the camera sees.
import { Mesh } from 'three';
import type * as threeTypes from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Kit } from './kit';
import type { CityDetail } from './detail';
import { grow } from './grow';
import { leafShader } from './leaf';
import type * as leafTypes from './leaf';
import { Detail, Lumps } from './lumps';
import { GRID } from './plan';
import type * as planTypes from './plan';
import { ballOf, bearing, drawn, Sweep } from './sweep';

/** Where the detail steps down (m from the window), and the most triangles a tree may have in each ring (docs/3D_STYLE.md "Asset standard", ASR2). */
export const RINGS = [150, 300, 900] as const,
  TREE_CAPS = [5000, 1450, 430, 170] as const;
const NEARER = [Detail.Sprayed, Detail.Round, Detail.Coarse] as const;
const detailAt = (away: number): Detail => NEARER[RINGS.findIndex((edge) => away < edge)] ?? Detail.Sparse;

/** The trees in their rings, in the order the rings first come. */
function ringsOf(list: readonly planTypes.Tree[], low: boolean): Map<Detail, planTypes.Tree[]> {
  const rings = new Map<Detail, planTypes.Tree[]>();
  for (const t of list) {
    // (a sweep draws one run of bearings, so a ring that mixes near and far trees draws every near tree in the far trees' wide band: Low merges
    // only the two near rings, which share a narrow band, and keeps the far rings apart)
    const raw = detailAt(Math.hypot(t.x - GRID.av0, t.z)),
      d = low && raw < Detail.Coarse ? Detail.Round : raw;
    const ring = rings.get(d);
    if (ring) {
      ring.push(t);
    } else {
      rings.set(d, [t]);
    }
  }
  return rings;
}

/** One ring's meshes (bark, where it has wood, then leaves) and what cuts them to the view. */
function plantRing(
  trees: readonly planTypes.Tree[],
  k: Kit,
  detailOf: (t: planTypes.Tree) => Detail,
): { meshes: Mesh[]; sweep: Sweep } {
  const cards = new Lumps(),
    wood: threeTypes.BufferGeometry[] = [],
    balls: threeTypes.Sphere[] = [],
    leafAt = [0],
    barkAt = [0];
  let bark = 0;
  for (const t of trees) {
    const v = cards.vertices,
      w = wood.length;
    grow(t, { cards, bark: wood }, detailOf(t));
    const ball = ballOf(cards.positions, v, cards.vertices);
    for (const g of wood.slice(w)) {
      const at = g.getAttribute('position');
      ball.union(ballOf(at.array, 0, at.count));
      bark += drawn(g);
    }
    balls.push(ball);
    leafAt.push(cards.indices);
    barkAt.push(bark);
  }
  const leaves = new Mesh(cards.geometry(), k.leaves),
    meshes: Mesh[] = [],
    runs = [{ mesh: leaves, at: leafAt }];
  if (wood.length > 0) {
    const b = new Mesh(mergeGeometries(wood, false), k.bark);
    meshes.push(b);
    runs.push({ mesh: b, at: barkAt });
  }
  meshes.push(leaves);
  return { meshes, sweep: new Sweep(balls, runs) };
}

/**
 * The trees' meshes (for each ring of their `Detail`: bark, leaves; each casts and takes shadows), what cuts them to the camera's view (a tree
 * a piece, `sweep.ts`), and their leaves' uniforms. Far from the window they are sparser (`Detail`).
 */
export function plantTrees(
  list: readonly planTypes.Tree[],
  k: Kit,
  city: CityDetail = 'high',
): { meshes: Mesh[]; sweeps: Sweep[]; leaf: leafTypes.LeafUniforms } {
  const low = city === 'low';
  // (at Low every ring is one mesh pair: the trees keep the coarse look their distance gives them, none finer than `Coarse`)
  const own = (t: planTypes.Tree): Detail => {
    const d = detailAt(Math.hypot(t.x - GRID.av0, t.z));
    return low && d < Detail.Coarse ? Detail.Coarse : d;
  };
  const meshes: Mesh[] = [],
    sweeps: Sweep[] = [];
  for (const trees of ringsOf(list, low).values()) {
    trees.sort((a, b) => bearing(a.x, a.z) - bearing(b.x, b.z));
    const ring = plantRing(trees, k, own);
    meshes.push(...ring.meshes);
    sweeps.push(ring.sweep);
  }
  for (const m of meshes) {
    m.castShadow = true;
    m.receiveShadow = true;
  }
  return { meshes, sweeps, leaf: leafShader(k.leaves) };
}

/** The triangles of one tree as built `away` metres from the window (the caps' test). */
export function treeTriangles(t: planTypes.Tree, away: number): number {
  const cards = new Lumps(),
    wood: threeTypes.BufferGeometry[] = [];
  grow(t, { cards, bark: wood }, detailAt(away));
  return cards.indices / 3 + wood.reduce((n, g) => n + drawn(g) / 3, 0);
}
