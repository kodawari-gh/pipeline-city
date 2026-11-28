// Type guards for the nodes of the scene graph and what they draw with.
import { Material, Mesh } from 'three';
import type * as threeTypes from 'three';

/** Is `o` a mesh (a skinned or an instanced one too)? */
export const isMesh = (o: threeTypes.Object3D): o is threeTypes.Mesh => o instanceof Mesh;

/** Is `m` a mesh drawn as many copies, each at its own matrix? */
export const isInstancedMesh = (m: threeTypes.Mesh): m is threeTypes.InstancedMesh =>
  'isInstancedMesh' in m && m.isInstancedMesh === true;

/** Is `o` a light, of any kind? */
export const isLight = (o: threeTypes.Object3D): o is threeTypes.Light => 'isLight' in o && o.isLight === true;

/** Is `o` a camera, of any kind? */
export const isCamera = (o: threeTypes.Object3D): o is threeTypes.Camera => 'isCamera' in o && o.isCamera === true;

const isMaterial = (m: unknown): m is threeTypes.Material => m instanceof Material;

/** The materials a node draws with: a mesh's, a line's, a sprite's (none for a node that draws nothing). */
export function materialsOf(o: threeTypes.Object3D): threeTypes.Material[] {
  if (!('material' in o)) {
    return [];
  }
  const list: unknown[] = Array.isArray(o.material) ? o.material : [o.material];
  return list.filter((m) => isMaterial(m));
}
