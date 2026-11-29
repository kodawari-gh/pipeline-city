// The opaque draws of a frame in program order (docs/render/case.md "Build my PC's frame"). three sorts them by material id, so the
// programs come mixed: each change of program uploads the lights and the camera again. `byProgram` puts the draws of one program in a row,
// then by material, then front to back. The depth buffer makes the picture the same in any order.
// Use: `renderer.setOpaqueSort(byProgram)`, and `rankMaterials` after a frame that drew new materials.
import type { Material, Object3D } from 'three';

interface Ranked {
  _rank?: number;
}

/** One draw of three's render list (the fields the sort reads). */
export interface DrawItem {
  id: number;
  groupOrder: number;
  renderOrder: number;
  z: number;
  material: Material;
}

const rankOf = (m: Material & Ranked): number => m._rank ?? 0;

const setRank = (m: Material & Ranked, rank: number): void => {
  m._rank = rank;
};

/** Meshes, lines, points and sprites carry a material. */
const hasMaterial = (o: Object3D): o is Object3D & { material: Material | Material[] } => 'material' in o;

/** three's own opaque order, with the material's program rank before its id. A material with no rank yet sorts first. */
export function byProgram(a: DrawItem, b: DrawItem): number {
  if (a.groupOrder !== b.groupOrder) {
    return a.groupOrder - b.groupOrder;
  }
  if (a.renderOrder !== b.renderOrder) {
    return a.renderOrder - b.renderOrder;
  }
  const ma = a.material,
    mb = b.material;
  if (ma !== mb) {
    const d = rankOf(ma) - rankOf(mb);
    if (d !== 0) {
      return d;
    }
    if (ma.id !== mb.id) {
      return ma.id - mb.id;
    }
  }
  if (a.z !== b.z) {
    return a.z - b.z;
  }
  return a.id - b.id;
}

/** Give each material under `root` its program's number (`programOf`: 0 when it has none yet) as its rank for `byProgram`. */
export function rankMaterials(root: Object3D, programOf: (m: Material) => number): void {
  root.traverse((o) => {
    if (!hasMaterial(o)) {
      return;
    }
    for (const m of [o.material].flat()) {
      setRank(m, programOf(m));
    }
  });
}
