// Which meshes a merge may take (merge.ts, palettemerge.ts, mergesiblings.ts, standinjoin.ts), and what makes two geometries mergeable.
import { Mesh, Object3D } from 'three';
import type * as threeTypes from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { stillMaterial } from './materials';
import { isMesh } from './shadowbounds';

/** A mesh with one material. */
export type PlainMesh = threeTypes.Mesh<threeTypes.BufferGeometry, threeTypes.Material>;
/** A mesh with one PBR material: what a palette merge takes. */
export type StandardMesh = threeTypes.Mesh<threeTypes.BufferGeometry, threeTypes.MeshStandardMaterial>;

export const isInstanced = (m: threeTypes.Mesh): m is threeTypes.InstancedMesh =>
  'isInstancedMesh' in m && m.isInstancedMesh === true;
export const isSkinned = (m: threeTypes.Mesh): boolean => 'isSkinnedMesh' in m && m.isSkinnedMesh === true;
export const isBatched = (m: threeTypes.Mesh): boolean => 'isBatchedMesh' in m && m.isBatchedMesh === true;
export const isStandard = (m: threeTypes.Material): m is threeTypes.MeshStandardMaterial =>
  'isMeshStandardMaterial' in m && m.isMeshStandardMaterial === true;

export const hasMorphs = (m: threeTypes.Mesh): boolean => Object.keys(m.geometry.morphAttributes).length > 0;

/** Does the mesh draw as three draws any mesh: no draw hook and no depth material of its own? */
export const drawsPlain = (m: threeTypes.Mesh): boolean =>
  m.onBeforeRender === Object3D.prototype.onBeforeRender && !m.customDepthMaterial && !m.customDistanceMaterial;

/** The mesh's shadow, order, culling and layer flags, as one key: meshes of two keys do not merge. */
export const drawKey = (m: threeTypes.Mesh): string =>
  `${m.castShadow}|${m.receiveShadow}|${m.renderOrder}|${m.frustumCulled}|${m.layers.mask}`;

/** One opaque material, three's own ray test, no copies, bones or morphs, and not mirrored. */
function plain(m: threeTypes.Mesh): m is PlainMesh {
  if (isInstanced(m) || isSkinned(m) || Array.isArray(m.material) || m.material.transparent) {
    return false;
  }
  if (m.matrixWorld.determinant() < 0) {
    return false;
  }
  return m.raycast === Mesh.prototype.raycast && !hasMorphs(m);
}

const moves = (o: threeTypes.Object3D): boolean => Boolean(o.userData['spin']) || Boolean(o.userData['live']);

/**
 * Can this mesh join a merge: a plain shown mesh with one opaque material, not picked (no id on it or over it), not see-through, not moving.
 * With `own` the root's own id does not count: the merged mesh stays under it, so a pick finds the same id.
 */
export function still(o: threeTypes.Object3D, root: threeTypes.Object3D, own = false): o is PlainMesh {
  if (!isMesh(o) || !plain(o)) {
    return false;
  }
  for (let p: threeTypes.Object3D | null = o; p; p = p === root ? null : p.parent) {
    if (!p.visible || (typeof p.userData['id'] === 'string' && !(own && p === root)) || moves(p)) {
      return false;
    }
  }
  return true;
}

/** May this mesh join a merge with its siblings: a plain shown mesh, one opaque material that no writer changes, nothing that code finds it by. */
export function loose(o: threeTypes.Object3D): o is StandardMesh {
  if (!isMesh(o) || isInstanced(o) || isSkinned(o) || isBatched(o) || Array.isArray(o.material)) {
    return false;
  }
  const { material } = o;
  return (
    o.visible &&
    o.name === '' &&
    Object.keys(o.userData).length === 0 &&
    isStandard(material) &&
    stillMaterial(material) &&
    !hasMorphs(o) &&
    o.matrixWorld.determinant() > 0 &&
    drawsPlain(o)
  );
}

const isInterleaved = (a: threeTypes.BufferAttribute | threeTypes.InterleavedBufferAttribute): boolean =>
  'isInterleavedBufferAttribute' in a && a.isInterleavedBufferAttribute;

/** The geometries as one (no groups). Null: they do not merge (the typing of `mergeGeometries` leaves that out). */
export const mergedGeometry = (parts: threeTypes.BufferGeometry[]): threeTypes.BufferGeometry | null =>
  mergeGeometries(parts, false);

/** The program inputs of a mesh's geometry: its attributes' names and formats (a merge needs them alike). Null: not one to merge. */
export function attrsKey(g: threeTypes.BufferGeometry, omit?: ReadonlySet<string>): string | null {
  if (g.drawRange.start !== 0 || g.drawRange.count !== Infinity) {
    return null;
  }
  const out: string[] = [];
  for (const k of Object.keys(g.attributes).toSorted()) {
    if (omit?.has(k) === true) {
      continue;
    }
    const a = g.getAttribute(k);
    if (isInterleaved(a)) {
      return null;
    }
    out.push(`${k}:${a.itemSize}:${a.array.constructor.name}:${a.normalized}`);
  }
  return out.join(',');
}
