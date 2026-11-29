// The palette merge over a root (merge.ts): still meshes whose materials differ only in colour, roughness and metalness become one mesh per
// cell of space.
import { Box3, Matrix4, Vector3 } from 'three';
import type * as threeTypes from 'three';
import { attrsKey, drawKey, drawsPlain, isStandard, still } from './mergeable';
import type * as mergeableTypes from './mergeable';
import { ON_VERTEX, paletteOf } from './palettematerial';
import { freeGone, paletteMesh } from './palettemesh';
import { stillMaterial } from './materials';
import { materialKey } from './sharing';

export interface PaletteOptions {
  /** Subtrees left as they are (built again after the build: the key rack). */
  skip?: readonly threeTypes.Object3D[];
  /** Whether a material may join (the room: one that takes its reflections, `RoomEnv`). */
  ok?: (m: threeTypes.Material) => boolean;
  /** Hears of each palette material, made from its set's first material (the room's reflections take it in). */
  twin?: (src: threeTypes.Material, copy: threeTypes.Material) => void;
  /** Hears of each material no mesh draws with any more, before it is disposed (its fields stay readable for the bake). */
  drop?: (m: threeTypes.Material) => void;
  /** The side of the cells of space (root units) kept apart, so each merged mesh stays small enough to be culled. */
  cell?: number;
}

/** A palette merge under way: its root, the matrix that takes the world into the root's frame, and its options. */
interface Merge {
  root: threeTypes.Object3D;
  toRoot: Matrix4;
  opt: PaletteOptions;
}

/** The meshes of one palette set and the key of its program. */
interface MeshSet {
  prog: string;
  meshes: mergeableTypes.StandardMesh[];
}

const box = new Box3(),
  mid = new Vector3(),
  toMiddle = new Matrix4();

function joins(x: threeTypes.Object3D, { root, opt }: Merge): x is mergeableTypes.StandardMesh {
  if (!still(x, root) || !isStandard(x.material)) {
    return false;
  }
  return stillMaterial(x.material) && (opt.ok?.(x.material) ?? true) && drawsPlain(x);
}

/** The cell of space the mesh's middle falls in, as one key. */
function cellOf(m: mergeableTypes.StandardMesh, { toRoot, opt }: Merge): string {
  const g = m.geometry,
    cell = opt.cell ?? Infinity;
  if (!g.boundingBox) {
    g.computeBoundingBox();
  }
  box
    .copy(g.boundingBox ?? new Box3())
    .applyMatrix4(toMiddle.multiplyMatrices(toRoot, m.matrixWorld))
    .getCenter(mid);
  return mid
    .toArray()
    .map((v) => (Number.isFinite(cell) ? Math.floor(v / cell) : 0))
    .join(',');
}

/** The sets of the meshes under the root that merge: by their cell, their draw flags (`drawKey`) and their program. */
function collect(into: Merge): MeshSet[] {
  const sets = new Map<string, MeshSet>(),
    skip = new Set(into.opt.skip);
  const walk = (x: threeTypes.Object3D): void => {
    if (skip.has(x)) {
      return;
    }
    if (joins(x, into)) {
      const key = materialKey(x.material, ON_VERTEX),
        attrs = attrsKey(x.geometry);
      if (key !== null && attrs !== null) {
        const prog = `${attrs}|${key}`,
          at = `${cellOf(x, into)}|${drawKey(x)}|${prog}`;
        const set = sets.get(at) ?? { prog, meshes: [] };
        sets.set(at, set);
        set.meshes.push(x);
      }
    }
    for (const c of x.children) {
      walk(c);
    }
  };
  walk(into.root);
  return [...sets.values()];
}

/** A set of two or more becomes one mesh on the root with a palette material. False: its meshes stay as they are. */
function replace({ root, toRoot, opt }: Merge, meshes: readonly mergeableTypes.StandardMesh[]): boolean {
  const [first] = meshes;
  if (!first || meshes.length < 2) {
    return false;
  }
  const src = first.material,
    pal = paletteOf(src),
    out = paletteMesh(meshes, toRoot, pal);
  if (!out) {
    pal.dispose();
    return false;
  }
  opt.twin?.(src, pal);
  for (const m of meshes) {
    m.parent?.remove(m);
  }
  root.add(out);
  return true;
}

/**
 * Merges the still meshes under `root` whose materials differ only in colour, roughness and metalness (`materialKey` without them): by that
 * key, by how they cast and take shadows, by their attributes and by the cell of space their middle falls in. Each set of two or more becomes
 * one mesh on the root with a palette material (`paletteOf`): it draws as the meshes did. A mesh that answers a click, moves, fades, glows or
 * has a writer (`own`), or a material of unknown inputs, stays as it is. The merged meshes keep their own attributes (the light map's `uv1`,
 * the baked occlusion). Returns how many meshes were merged.
 */
export function mergePalette(root: threeTypes.Object3D, o: PaletteOptions = {}): number {
  root.updateMatrixWorld(true);
  const into: Merge = { root, toRoot: root.matrixWorld.clone().invert(), opt: o },
    gone: mergeableTypes.StandardMesh[] = [];
  // (made in the order of their programs: three draws by material, and the palette materials of one program side by side change no program)
  const sets = collect(into).toSorted((a, b) => Number(a.prog > b.prog) - Number(a.prog < b.prog));
  for (const { meshes } of sets) {
    if (replace(into, meshes)) {
      gone.push(...meshes);
    }
  }
  freeGone(root, gone, o.drop);
  return gone.length;
}
