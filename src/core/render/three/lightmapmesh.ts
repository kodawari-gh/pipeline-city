// The room's meshes as the bake sees them: which surfaces take a lightmap, and the hash a mesh is known by (`lightmapmix.ts` re-exports these;
// `tools/bake/` finds its receivers with the same ones).
import { Vector3 } from 'three';
import type * as threeTypes from 'three';

/** A receiver has at least this much surface (m²): a smaller thing only blocks light (a key, a cup's handle). */
export const MIN_AREA = 0.02;

/** One 32-bit FNV-1a step for each value (as a whole number) onto the hash `from`. */
function fold(from: number, values: ArrayLike<number>): number {
  let h = from;
  // oxlint-disable-next-line typescript/prefer-for-of -- an `ArrayLike` is not iterable
  for (let i = 0; i < values.length; i++) {
    h = Math.imul(h ^ Math.round(values[i] ?? 0), 0x01_00_01_93);
  }
  return h;
}

/** A 32-bit FNV-1a over the positions (in the room's frame, whole units) and the triangles: the same mesh, built again, has the same hash. */
export function meshHash(pos: ArrayLike<number>, index: ArrayLike<number> | null): string {
  const positions = fold(0x81_1c_9d_c5, pos),
    h = index ? fold(positions, index) : positions;
  return `${pos.length / 3}-${(h >>> 0).toString(16).padStart(8, '0')}`;
}

/** Is it a standard (physically based) material, or one built on that. */
const isStandard = (m: threeTypes.Material): m is threeTypes.MeshStandardMaterial =>
  'isMeshStandardMaterial' in m && Boolean(m.isMeshStandardMaterial);

/** A lit, opaque surface that does not glow: it blocks light and bounces it (a glow's mesh would shut its own lamp in). */
export function solid(m: threeTypes.Material): m is threeTypes.MeshStandardMaterial {
  return isStandard(m) && !m.transparent && m.opacity >= 1 && m.emissive.getHex() === 0;
}

/** Does the geometry carry baked vertex occlusion (`vertexao.ts`): a prop or a plant, which keeps it instead of a lightmap. */
export function hasAo(g: threeTypes.BufferGeometry): boolean {
  for (const v of g.attributes['_ao']?.array ?? []) {
    if (v < 0.999) {
      return true;
    }
  }
  return false;
}

/** Is it drawn: its own flag and all those above it. */
export const shown = (o: threeTypes.Object3D): boolean => {
  for (let p: threeTypes.Object3D | null = o; p; p = p.parent) {
    if (!p.visible) {
      return false;
    }
  }
  return true;
};

/** A geometry's positions through `k` (to the room's frame), as the bake's export reads them (Float32, so the hash rounds the same values). */
export function framed(g: threeTypes.BufferGeometry, k: threeTypes.Matrix4): Float32Array {
  const p = g.getAttribute('position'),
    out = new Float32Array(3 * p.count),
    v = new Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).applyMatrix4(k);
    out.set([v.x, v.y, v.z], 3 * i);
  }
  return out;
}

/** The surface of the triangles (units²). */
export function area(pos: Float32Array, index: ArrayLike<number> | null): number {
  const a = new Vector3(),
    b = new Vector3(),
    c = new Vector3(),
    n = index ? index.length : pos.length / 3,
    at = (t: number) => 3 * (index ? (index[t] ?? 0) : t);
  let s = 0;
  for (let t = 0; t + 2 < n; t += 3) {
    a.fromArray(pos, at(t));
    b.fromArray(pos, at(t + 1)).sub(a);
    c.fromArray(pos, at(t + 2)).sub(a);
    s += b.cross(c).length() / 2;
  }
  return s;
}
