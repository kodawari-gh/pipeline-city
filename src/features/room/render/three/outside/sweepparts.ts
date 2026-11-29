// The steps `sweptMerge` and its reference share, or `sweptMerge` takes apart (`sweep.ts` holds both and the `Sweep` they return): a material's
// meshes, a mesh's triangles written in the root's frame and the one mesh that replaces its pieces.
import { BufferAttribute, BufferGeometry, Float32BufferAttribute, Matrix3, Matrix4, Mesh, Vector3 } from 'three';
import type * as threeTypes from 'three';

/** The attributes a merged street mesh keeps, besides those its caller names. */
export const KEEP: ReadonlySet<string> = new Set(['position', 'normal', 'uv']);

const isMesh = (o: threeTypes.Object3D): o is Mesh => 'isMesh' in o && o.isMesh === true;

/** The first of a list that is known to hold one. */
export function firstOf<T>(list: readonly T[]): T {
  const [first] = list;
  if (first === undefined) {
    throw new Error('sweep: an empty list');
  }
  return first;
}

/** The meshes under `root` on `mat`, in the tree's order. */
export function meshesOn(root: threeTypes.Object3D, mat: threeTypes.Material): Mesh[] {
  const meshes: Mesh[] = [];
  root.traverse((o) => {
    if (isMesh(o) && o.material === mat) {
      meshes.push(o);
    }
  });
  return meshes;
}

/** A copy of a mesh's geometry in the root's frame: unindexed, with only a position, a normal, a uv and `keep`, and bounded. */
export function plainGeometry(m: Mesh, toRoot: Matrix4, keep: readonly string[]): BufferGeometry {
  let g = m.geometry.clone().applyMatrix4(new Matrix4().multiplyMatrices(toRoot, m.matrixWorld));
  if (g.index) {
    g = g.toNonIndexed();
  }
  for (const k of Object.keys(g.attributes)) {
    if (!KEEP.has(k) && !keep.includes(k)) {
      g.deleteAttribute(k);
    }
  }
  if (!g.hasAttribute('normal')) {
    g.computeVertexNormals();
  }
  if (!g.hasAttribute('uv')) {
    const { count } = g.getAttribute('position');
    g.setAttribute('uv', new Float32BufferAttribute(new Float32Array(count * 2), 2));
  }
  g.clearGroups();
  g.computeBoundingSphere();
  return g;
}

/** Where each piece starts in the merged mesh (then its end), from each piece's vertex count. */
export function startsOf(counts: readonly number[]): number[] {
  const at = [0];
  let end = 0;
  for (const n of counts) {
    end += n;
    at.push(end);
  }
  return at;
}

/** The merged mesh in place of its originals, on `root`, casting and receiving shadows as the first of them did. */
export function replaceMeshes(
  root: threeTypes.Object3D,
  merged: { geometry: BufferGeometry; material: threeTypes.Material },
  originals: readonly Mesh[],
): Mesh {
  const mesh = new Mesh(merged.geometry, merged.material),
    first = firstOf(originals);
  for (const m of originals) {
    m.parent?.remove(m);
  }
  mesh.castShadow = first.castShadow;
  mesh.receiveShadow = first.receiveShadow;
  root.add(mesh);
  return mesh;
}

/** One mesh's vertices in the shared arrays (`from` to `to`), the middle of their box in the root's frame, and the attributes it holds. */
export interface Part {
  mesh: Mesh;
  from: number;
  to: number;
  x: number;
  z: number;
  cols: Map<string, number>;
}

/** The shared arrays the meshes' vertices are written to, one an attribute, and the scratch objects that write them. */
export interface Apart {
  cols: Map<string, Float32Array>;
  pos: Float32Array;
  nrm: Float32Array;
  toRoot: Matrix4;
  m4: Matrix4;
  n3: Matrix3;
  v: Vector3;
}

/** The mesh to write: where it starts in the arrays, its vertex count and its attributes. */
export interface Slot {
  mesh: Mesh;
  from: number;
  count: number;
  cols: Map<string, number>;
}

/** Empty arrays for `total` vertices of the attributes `sizes`. */
export function apartArrays(sizes: Map<string, number>, total: number, toRoot: Matrix4): Apart {
  const cols = new Map<string, Float32Array>([...sizes].map(([k, s]) => [k, new Float32Array(total * s)] as const)),
    pos = cols.get('position'),
    nrm = cols.get('normal');
  if (!pos || !nrm) {
    throw new Error('sweep: a merge needs positions and normals');
  }
  return { cols, pos, nrm, toRoot, m4: new Matrix4(), n3: new Matrix3(), v: new Vector3() };
}

const floatsOf = (g: BufferGeometry, name: string): Float32Array | null => {
  const array = g.hasAttribute(name) ? g.getAttribute(name).array : null;
  return array instanceof Float32Array ? array : null;
};

/** A mesh's positions, and its normals if it has them, in the root's frame. */
function writePoints(out: Apart, { mesh, from, count }: Slot): void {
  const g = mesh.geometry,
    idx = g.index?.array,
    own = floatsOf(g, 'normal'),
    src = floatsOf(g, 'position');
  if (!src) {
    throw new Error('sweep: a mesh with no float positions');
  }
  const { pos, nrm, m4, n3, v } = out;
  n3.getNormalMatrix(m4.multiplyMatrices(out.toRoot, mesh.matrixWorld));
  for (let j = 0; j < count; j++) {
    const s = 3 * (idx ? (idx[j] ?? 0) : j),
      d = 3 * (from + j);
    v.fromArray(src, s).applyMatrix4(m4);
    pos[d] = v.x;
    pos[d + 1] = v.y;
    pos[d + 2] = v.z;
    if (own) {
      v.fromArray(own, s).applyNormalMatrix(n3);
      nrm[d] = v.x;
      nrm[d + 1] = v.y;
      nrm[d + 2] = v.z;
    }
  }
  if (!own) {
    // (no normals: flat ones from the triangles, as the reference's `computeVertexNormals` on the unindexed mesh)
    const flat = new BufferGeometry().setAttribute(
      'position',
      new BufferAttribute(pos.subarray(3 * from, 3 * (from + count)), 3),
    );
    flat.computeVertexNormals();
    nrm.set(flat.getAttribute('normal').array, 3 * from);
  }
}

/** The mesh's other attributes. (One with no uv leaves its place in the array at 0, as the reference's zeros.) */
function writeColumns(out: Apart, { mesh, from, count, cols }: Slot): void {
  const g = mesh.geometry,
    idx = g.index?.array;
  for (const [name, size] of cols) {
    const src = name === 'position' || name === 'normal' ? null : floatsOf(g, name),
      col = out.cols.get(name);
    if (!src || !col) {
      continue;
    }
    for (let j = 0; j < count; j++) {
      const s = size * (idx ? (idx[j] ?? 0) : j),
        d = size * (from + j);
      for (let c = 0; c < size; c++) {
        col[d + c] = src[s + c] ?? 0;
      }
    }
  }
}

/** The middle, on the ground, of the box of the vertices `from` to `to` (not included). */
function middleOf(pos: Float32Array, from: number, to: number): { x: number; z: number } {
  let x0 = Infinity,
    x1 = -Infinity,
    z0 = Infinity,
    z1 = -Infinity;
  for (let j = from; j < to; j++) {
    const x = pos[3 * j] ?? 0,
      z = pos[3 * j + 2] ?? 0;
    if (x < x0) {
      x0 = x;
    }
    if (x > x1) {
      x1 = x;
    }
    if (z < z0) {
      z0 = z;
    }
    if (z > z1) {
      z1 = z;
    }
  }
  return to > from ? { x: (x0 + x1) * 0.5, z: (z0 + z1) * 0.5 } : { x: 0, z: 0 };
}

/** Write one mesh's triangles into the shared arrays. */
export function writePart(out: Apart, slot: Slot): Part {
  writePoints(out, slot);
  writeColumns(out, slot);
  const to = slot.from + slot.count;
  return { mesh: slot.mesh, from: slot.from, to, ...middleOf(out.pos, slot.from, to), cols: slot.cols };
}

/** The pieces' vertices in their order, the attributes in the order of the first piece's first mesh (as `mergeGeometries`). */
export function gatherPieces(out: Apart, pieces: readonly (readonly Part[])[], total: number): BufferGeometry {
  const g = new BufferGeometry();
  for (const [name, size] of firstOf(firstOf(pieces)).cols) {
    const col = new Float32Array(total * size),
      from = out.cols.get(name);
    if (!from) {
      throw new Error(`sweep: no array for ${name}`);
    }
    let o = 0;
    for (const q of pieces.flat()) {
      col.set(from.subarray(size * q.from, size * q.to), size * o);
      o += q.to - q.from;
    }
    g.setAttribute(name, new BufferAttribute(col, size));
  }
  return g;
}
