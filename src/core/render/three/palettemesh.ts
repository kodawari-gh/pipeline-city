// One mesh of many, each vertex with its mesh's colour, roughness and metalness, for the palette merge (merge.ts): its parts, its lower
// detail level, and what the meshes it took in leave behind.
import { BufferAttribute, BufferGeometry, Matrix4, Mesh } from 'three';
import type * as threeTypes from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { StandardMesh } from './mergeable';
import { isMesh } from './shadowbounds';

/**
 * A mesh a palette mesh took in, as it was (its geometry, its material), and its matrix in the palette mesh's own frame: the palette mesh's
 * `matrixWorld` times `inMesh` puts it where it stood (`mergePalette` merges on the root, `mergeSiblings` on each parent). The light bake reads it.
 */
export interface Part {
  mesh: threeTypes.Mesh;
  inMesh: Matrix4;
}
const partsBy = new WeakMap<threeTypes.Object3D, readonly Part[]>();
/** The meshes a palette mesh was merged from; none for any other object (`tools/bake/scene.ts` exports them in its place). */
export const partsOf = (o: threeTypes.Object3D): readonly Part[] => partsBy.get(o) ?? [];

/** A part about to merge. */
interface Placed {
  mesh: StandardMesh;
  inMesh: Matrix4;
}

/** The geometry `of` each part's mesh, placed and painted, as one (unindexed, no groups). Null: they do not merge. */
function joined(
  parts: readonly Placed[],
  of: (m: StandardMesh) => threeTypes.BufferGeometry,
): threeTypes.BufferGeometry | null {
  // (the copies are temporary: `mergeGeometries` copies their data, so each is freed once it has merged, the null result too)
  const temps: threeTypes.BufferGeometry[] = [];
  const copies = parts.map(({ mesh, inMesh }) => {
    let x = of(mesh).clone().applyMatrix4(inMesh);
    temps.push(x);
    if (x.index) {
      x = x.toNonIndexed();
      temps.push(x);
    }
    x.clearGroups();
    return painted(x, mesh.material);
  });
  const g = mergeGeometries(copies, false);
  for (const t of temps) {
    t.dispose();
  }
  return g;
}

/** Gives `out` the shadow, order and layer flags of `from`. */
export function copyDraw(from: threeTypes.Mesh, out: threeTypes.Mesh): void {
  out.castShadow = from.castShadow;
  out.receiveShadow = from.receiveShadow;
  out.renderOrder = from.renderOrder;
  out.layers.mask = from.layers.mask;
}

/**
 * One mesh of `meshes` in the frame `toFrame` takes them to (unindexed, no groups), each vertex with its mesh's colour, roughness and metalness
 * (`_pc`, `_prm`), drawn with `material` (a palette material). It copies the first mesh's shadow, order, culling, layer and ray flags, and keeps
 * the meshes it took in (`partsOf`). Null: the geometries do not merge.
 */
export function paletteMesh(
  meshes: readonly StandardMesh[],
  toFrame: Matrix4,
  material: threeTypes.MeshStandardMaterial,
): threeTypes.Mesh | null {
  const parts = meshes.map((m) => ({ mesh: m, inMesh: new Matrix4().multiplyMatrices(toFrame, m.matrixWorld) }));
  const g = joined(parts, (m) => m.geometry),
    [first] = meshes;
  if (!g || !first) {
    return null;
  }
  // (a mesh with a lower detail level, `lowOf`: the merged mesh carries the level too, each other mesh in it as it is)
  const low = meshes.some((m) => lowOf(m.geometry) !== undefined)
    ? joined(parts, (m) => lowOf(m.geometry) ?? m.geometry)
    : null;
  if (low) {
    g.userData['low'] = low;
  }
  const out = new Mesh(g, material);
  copyDraw(first, out);
  out.frustumCulled = first.frustumCulled;
  Reflect.set(out, 'raycast', Reflect.get(first, 'raycast'));
  out.name = 'merged';
  partsBy.set(out, parts);
  return out;
}

const isGeometry = (x: unknown): x is threeTypes.BufferGeometry => x instanceof BufferGeometry;

/**
 * A geometry at a lower detail level, in the same space (`geometry.userData.low`, LOD-01), or undefined. A builder sets it on a part that is
 * costly and seen small from far (a fan's housing); a merge carries it on (`paletteMesh`) and a distance stand-in draws it (`standIns`). It
 * stays off the GPU until a stand-in copies it. The shared builders set one too (`softBox`, `post`, `drum`, `rod`, `tube` in geometry.ts,
 * LOD-05), and a caller may then change the full geometry in place. So a level counts only while it still fits: the same attributes (a
 * merge needs them, and baked occlusion or a second UV set has no copy on it) and the same bounds, within 2 % of the size.
 */
export function lowOf(g: threeTypes.BufferGeometry): threeTypes.BufferGeometry | undefined {
  const low: unknown = g.userData['low'];
  if (!isGeometry(low)) {
    return undefined;
  }
  const names = Object.keys(g.attributes);
  if (names.length !== Object.keys(low.attributes).length || !names.every((k) => low.hasAttribute(k))) {
    return undefined;
  }
  g.computeBoundingBox();
  low.computeBoundingBox();
  const { boundingBox: a } = g,
    { boundingBox: b } = low;
  if (!a || !b) {
    return undefined;
  }
  const tol = 0.02 * a.min.distanceTo(a.max) + 1e-6;
  return a.min.distanceTo(b.min) <= tol && a.max.distanceTo(b.max) <= tol ? low : undefined;
}

/** Gives each vertex of `x` the material's colour, roughness and metalness (`_pc`, `_prm`: what a palette material reads). */
export function painted(x: threeTypes.BufferGeometry, m: threeTypes.MeshStandardMaterial): threeTypes.BufferGeometry {
  const { color: c, roughness, metalness } = m;
  const { count } = x.getAttribute('position'),
    pc = new Float32Array(3 * count),
    prm = new Float32Array(2 * count);
  for (let i = 0; i < count; i++) {
    pc[3 * i] = c.r;
    pc[3 * i + 1] = c.g;
    pc[3 * i + 2] = c.b;
    prm[2 * i] = roughness;
    prm[2 * i + 1] = metalness;
  }
  x.setAttribute('_pc', new BufferAttribute(pc, 3));
  x.setAttribute('_prm', new BufferAttribute(prm, 2));
  return x;
}

/** What no mesh under `root` draws with any more leaves the GPU (its fields stay for the bake's export); `drop` hears of each material. */
export function freeGone(
  root: threeTypes.Object3D,
  gone: readonly StandardMesh[],
  drop?: (m: threeTypes.Material) => void,
): void {
  const used = new Set<unknown>();
  root.traverse((x) => {
    if (isMesh(x)) {
      used.add(x.geometry);
      for (const a of [x.material].flat()) {
        used.add(a);
      }
    }
  });
  for (const { material, geometry } of gone) {
    if (!used.has(material)) {
      used.add(material);
      drop?.(material);
      material.dispose();
    }
    if (!used.has(geometry)) {
      used.add(geometry);
      geometry.dispose();
    }
  }
}
