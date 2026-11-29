// Still scenery in few draw calls: the meshes under a root that share a material become one mesh (`mergeStatic`, here). The room builds each
// plank, book and cushion as its own mesh (easy to place and to read); merged, a frame draws one mesh per material, and the shadow scan walks
// far fewer. Then the palette merge (`mergePalette`, palettemerge.ts): still meshes whose materials differ only in colour, roughness and
// metalness become one mesh per cell of space, each vertex with its mesh's three values, so a frame changes material far less often.
// `mergeSiblings` (mergesiblings.ts) does the same inside each parent of a built model (the machine): its parts keep their ids, fades, motion
// and picks. `standIns` (standins.ts) merges across parents for a distance (`partlod.ts`): the meshes stay in the tree, and a stand-in draws
// in their place. The other code takes all of them from here.
import { Color, Float32BufferAttribute, Matrix4, Mesh } from 'three';
import type * as threeTypes from 'three';
import { mergedGeometry, still } from './mergeable';
import type * as mergeableTypes from './mergeable';

export { mergeSiblings, mergeSiblingsSteps, mergeWithin } from './mergesiblings';
export { palettePatch } from './palettematerial';
export { mergePalette } from './palettemerge';
export { lowOf, partsOf } from './palettemesh';
export { standInKey } from './standinjoin';
export { standIns } from './standins';

const KEEP = new Set(['position', 'normal', 'uv']);

export interface StaticOptions {
  /** The root is a prop with an id of its own (a router, a lamp): its meshes merge on it, and a pick still finds the prop. */
  own?: boolean;
  /** Only the meshes it takes merge (the glowing ones: `glows`). */
  ok?: (m: threeTypes.Mesh) => boolean;
}

/** Does this mesh glow? Its lights of one material can merge: one writer sets the glow of them all, merged or not. */
export const glows = (m: threeTypes.Mesh): boolean => {
  const e: unknown = Reflect.get(m.material, 'emissive');
  return e instanceof Color && e.r + e.g + e.b > 0;
};

/**
 * The geometry in the root's frame, unindexed, with only a position, a normal and a uv (so every kind merges with every other), and its baked
 * occlusion when the whole set has one (`vertexao.ts`).
 */
function prepared(m: mergeableTypes.PlainMesh, toRoot: Matrix4, ao: boolean): threeTypes.BufferGeometry {
  let g = m.geometry.clone().applyMatrix4(new Matrix4().multiplyMatrices(toRoot, m.matrixWorld));
  if (g.index) {
    g = g.toNonIndexed();
  }
  for (const k of Object.keys(g.attributes)) {
    if (!KEEP.has(k) && !(ao && k === '_ao')) {
      g.deleteAttribute(k);
    }
  }
  if (!g.hasAttribute('normal')) {
    g.computeVertexNormals();
  }
  if (!g.hasAttribute('uv')) {
    const zeros = new Float32Array(g.getAttribute('position').count * 2);
    g.setAttribute('uv', new Float32BufferAttribute(zeros, 2));
  }
  g.clearGroups();
  return g;
}

/** The still meshes under the root, in sets that draw alike: one material, one pair of shadow flags, one layer mask. */
function staticSets(root: threeTypes.Object3D, opt: StaticOptions): mergeableTypes.PlainMesh[][] {
  const sets = new Map<string, mergeableTypes.PlainMesh[]>();
  root.traverse((o) => {
    if (!still(o, root, opt.own) || opt.ok?.(o) === false) {
      return;
    }
    const k = `${o.material.uuid}|${o.castShadow}|${o.receiveShadow}|${o.layers.mask}`,
      set = sets.get(k) ?? [];
    sets.set(k, set);
    set.push(o);
  });
  return [...sets.values()];
}

/** A set of two or more becomes one mesh on the root, which draws as its meshes did; they leave the tree. False: they stay as they are. */
function mergeSet(root: threeTypes.Object3D, toRoot: Matrix4, meshes: readonly mergeableTypes.PlainMesh[]): boolean {
  const [first] = meshes;
  if (!first || meshes.length < 2) {
    return false;
  }
  const ao = meshes.every((m) => m.geometry.hasAttribute('_ao'));
  const parts = meshes.map((m) => prepared(m, toRoot, ao)),
    g = mergedGeometry(parts);
  if (!g) {
    return false;
  }
  for (const m of meshes) {
    m.parent?.remove(m);
  }
  const out = new Mesh(g, first.material);
  out.castShadow = first.castShadow;
  out.receiveShadow = first.receiveShadow;
  out.layers.mask = first.layers.mask;
  out.name = 'merged';
  root.add(out);
  return true;
}

/**
 * Merge the still meshes under `root` by material (and by how they cast and take shadows, and by their layers): each set becomes one mesh on
 * the root, the originals leave the tree. A mesh with an id over it (it answers a click), a see-through, transparent, instanced or moving one
 * stays as it is. Call it once the root is built, before it is drawn. Returns how many meshes were merged.
 */
export function mergeStatic(root: threeTypes.Object3D, opt: StaticOptions = {}): number {
  root.updateMatrixWorld(true);
  const toRoot = root.matrixWorld.clone().invert();
  let n = 0;
  for (const meshes of staticSets(root, opt)) {
    if (mergeSet(root, toRoot, meshes)) {
      n += meshes.length;
    }
  }
  return n;
}
