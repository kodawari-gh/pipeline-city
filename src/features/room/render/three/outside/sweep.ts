// The city's big meshes, cut to what the window's camera sees. A mesh holds its pieces (a building, a tree) in the order of their bearing from
// the window, so the pieces a camera sees through it lie in one run, from the first it sees to the last: the mesh draws only that run. A ring
// of the city (its pieces at about the same distance) is one mesh, so a run holds few pieces it does not see, and each ring is one draw call.
// The streets' many small things (their paint, their lamps, the tree pits) are one mesh a material, in bearing order too (`sweptMerge`; its
// steps are in `sweepparts.ts`).
import { Sphere, Vector3 } from 'three';
import type * as threeTypes from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GRID } from './plan';
import {
  apartArrays,
  firstOf,
  gatherPieces,
  KEEP,
  meshesOn,
  plainGeometry,
  replaceMeshes,
  startsOf,
  writePart,
} from './sweepparts';

/** The bearing of (x, z) from the window (rad): 0 straight out (north, -z), negative to the west. */
export const bearing = (x: number, z: number): number => Math.atan2(x - GRID.av0, -z);

/** The ball round the vertices `from` to `to` (not included) of a position array. */
export function ballOf(pos: ArrayLike<number>, from: number, to: number): Sphere {
  const lo = new Vector3(Infinity, Infinity, Infinity),
    hi = new Vector3(-Infinity, -Infinity, -Infinity),
    p = new Vector3();
  for (let i = from; i < to; i++) {
    // (NaN: a position past the array's end, which the range never asks for)
    p.set(pos[3 * i] ?? Number.NaN, pos[3 * i + 1] ?? Number.NaN, pos[3 * i + 2] ?? Number.NaN);
    lo.min(p);
    hi.max(p);
  }
  return to > from
    ? new Sphere(lo.clone().add(hi).multiplyScalar(0.5), lo.distanceTo(hi) / 2)
    : new Sphere(new Vector3(), -1);
}

/** Where a geometry's draw counts: its index, or its vertices when it has none. */
export const drawn = (g: threeTypes.BufferGeometry): number =>
  g.index ? g.index.count : g.getAttribute('position').count;

/** A mesh, and where each piece starts in it (then its end). */
interface Run {
  mesh: threeTypes.Mesh;
  at: readonly number[];
}

/** The pieces of one or more meshes in bearing order: each piece's ball, and for each mesh where each piece starts in it (then its end). */
export class Sweep {
  private readonly balls: readonly Sphere[];
  private readonly runs: readonly Run[];

  constructor(balls: readonly Sphere[], runs: readonly Run[]) {
    this.balls = balls;
    this.runs = runs;
  }

  /**
   * Each mesh draws the run of pieces from the first that `seen` (the camera's frustum) holds to the last; with no `seen`, every piece. `also`: a
   * second frustum whose pieces join the run (the sun's shadow box, on a frame that draws its map: the pieces behind the camera that cast into it).
   */
  cut(seen?: threeTypes.Frustum, also?: threeTypes.Frustum): void {
    let a = 0,
      b = this.balls.length;
    if (seen) {
      a = -1;
      b = -1;
      for (let k = 0; k < this.balls.length; k++) {
        const ball = this.balls[k];
        if (ball && (seen.intersectsSphere(ball) || (also && also.intersectsSphere(ball)))) {
          if (a < 0) {
            a = k;
          }
          b = k + 1;
        }
      }
      if (a < 0) {
        a = 0;
        b = 0;
      }
    }
    for (const { mesh, at } of this.runs) {
      // (every run holds a start a ball, and its end)
      const s = at[a] ?? 0,
        n = (at[b] ?? s) - s;
      mesh.geometry.setDrawRange(s, n);
      mesh.visible = n > 0;
    }
  }
}

/** `sweptMerge` cuts by cells of the ground this size (m), not mesh by mesh: far fewer balls to test a draw. */
const CELL = 24;

/** How `sweptMerge` cuts: by cells of the ground `cell` m wide; `keep`: the attributes a mesh keeps besides a position, a normal and a uv. */
export interface MergeOptions {
  cell?: number | undefined;
  keep?: readonly string[];
}

/** The sweep of one merged mesh: a ball round each piece's vertices (`at`: where each starts, then the end). */
function sweepOf(mesh: threeTypes.Mesh, at: readonly number[]): Sweep {
  const pos = mesh.geometry.getAttribute('position').array;
  return new Sweep(
    at.slice(1).map((to, k) => ballOf(pos, at[k] ?? to, to)),
    [{ mesh, at }],
  );
}

/** `items` by their cell of the ground (`cell` m, at their x and z), the cells in the bearing order of their items' mean place. */
function cellsOf<T extends { x: number; z: number }>(items: readonly T[], cell: number): T[][] {
  const cells = new Map<string, { items: T[]; x: number; z: number }>();
  for (const it of items) {
    const key = `${Math.floor(it.x / cell)},${Math.floor(it.z / cell)}`,
      c = cells.get(key) ?? { items: [], x: 0, z: 0 };
    cells.set(key, c);
    c.items.push(it);
    c.x += it.x;
    c.z += it.z;
  }
  return [...cells.values()]
    .map((c) => ({ items: c.items, b: bearing(c.x / c.items.length, c.z / c.items.length) }))
    .toSorted((p, q) => p.b - q.b)
    .map((c) => c.items);
}

/** One material's meshes as one mesh, a geometry a mesh; null when there are not two to merge. */
function referenceMerge(
  root: threeTypes.Object3D,
  mat: threeTypes.Material,
  { cell = CELL, keep = [] }: MergeOptions,
): Sweep | null {
  const toRoot = root.matrixWorld.clone().invert();
  // each mesh in the root's frame
  const items = meshesOn(root, mat).map((mesh) => {
    const geometry = plainGeometry(mesh, toRoot, keep),
      ball = geometry.boundingSphere;
    if (!ball) {
      throw new Error('plainGeometry gave no bounding sphere');
    }
    const { x, z } = ball.center;
    return { mesh, geometry, x, z };
  });
  // the cells in bearing order, each a piece of the one mesh
  const pieces = cellsOf(items, cell),
    inOrder = pieces.flat(),
    gs = inOrder.map((p) => p.geometry),
    geometry = gs.length > 1 ? mergeGeometries(gs, false) : null;
  if (!geometry) {
    return null;
  }
  const at = startsOf(pieces.map((p) => p.reduce((n, q) => n + q.geometry.getAttribute('position').count, 0))),
    // (the shadows are those of the first piece's first mesh)
    originals = inOrder.map((p) => p.mesh);
  return sweepOf(replaceMeshes(root, { geometry, material: mat }, originals), at);
}

/**
 * Merge the meshes under `root` on each of `mats` into one mesh a material on `root` (in its frame, unindexed, with only a position, a normal
 * and a uv), each cell of the ground (`CELL`) a piece, in bearing order; returns the sweeps that cut them. The originals leave the tree. Call
 * it before `mergeStatic`. The plain way, a geometry a mesh (clone, transform, unindex, bound): `sweptMerge` does the same without them, and
 * sends a material it cannot take (a packed or interleaved attribute, a morph target) here. The tests hold the two to the same result.
 */
export function sweptMergeReference(
  root: threeTypes.Object3D,
  mats: readonly threeTypes.Material[],
  options: MergeOptions = {},
): Sweep[] {
  root.updateMatrixWorld(true);
  return mats.flatMap((mat) => referenceMerge(root, mat, options) ?? []);
}

/** What a mesh holds once merged: its attributes and their item sizes, as the reference leaves them (the kept ones in their order, then a normal and a uv if it had none). Null: plain floats it is not. */
export function columnsOf(g: threeTypes.BufferGeometry, keep: readonly string[]): Map<string, number> | null {
  if (Object.keys(g.morphAttributes).length > 0) {
    return null;
  }
  const cols = new Map<string, number>();
  for (const k of Object.keys(g.attributes)) {
    if (!KEEP.has(k) && !keep.includes(k)) {
      continue;
    }
    const a = g.getAttribute(k);
    // (only an interleaved attribute holds the flag)
    if ('isInterleavedBufferAttribute' in a || !(a.array instanceof Float32Array) || a.normalized) {
      return null;
    }
    cols.set(k, a.itemSize);
  }
  if (cols.get('position') !== 3 || (cols.has('normal') && cols.get('normal') !== 3)) {
    return null;
  }
  if (!cols.has('normal')) {
    cols.set('normal', 3);
  }
  if (!cols.has('uv')) {
    cols.set('uv', 2);
  }
  return cols;
}

const sameColumns = (a: Map<string, number>, b: Map<string, number>): boolean =>
  a.size === b.size && [...a].every(([k, s]) => b.get(k) === s);

/** Each mesh's columns, when every mesh holds the same attributes at the same sizes; else null. */
function sharedColumns(
  meshes: readonly threeTypes.Mesh[],
  keep: readonly string[],
): { sizes: Map<string, number>; each: Map<string, number>[] } | null {
  const each: Map<string, number>[] = [];
  for (const m of meshes) {
    const cols = columnsOf(m.geometry, keep);
    if (!cols || !sameColumns(each[0] ?? cols, cols)) {
      return null;
    }
    each.push(cols);
  }
  return { sizes: firstOf(each), each };
}

/** One material's meshes (two or more, of the same attributes) as one mesh, their triangles written into one array an attribute. */
function fastMerge(
  root: threeTypes.Object3D,
  mat: threeTypes.Material,
  { meshes, sizes, each, cell }: SameColumns,
): Sweep {
  const counts = meshes.map((m) => drawn(m.geometry)),
    total = counts.reduce((a, b) => a + b, 0),
    apart = apartArrays(sizes, total, root.matrixWorld.clone().invert());
  let at = 0;
  const parts = meshes.map((mesh, i) => {
    const cols = each[i],
      count = counts[i];
    if (!cols || count === undefined) {
      throw new Error('a mesh to merge without its columns');
    }
    const part = writePart(apart, { mesh, from: at, count, cols });
    at = part.to;
    return part;
  });
  // the cells in bearing order, each a piece of the one mesh
  const pieces = cellsOf(parts, cell),
    geometry = gatherPieces(apart, pieces, total),
    starts = startsOf(pieces.map((p) => p.reduce((n, q) => n + q.to - q.from, 0))),
    originals = pieces.flat().map((q) => q.mesh);
  return sweepOf(replaceMeshes(root, { geometry, material: mat }, originals), starts);
}

/** A material's meshes and their attributes, all the same, to merge by cells `cell` m wide. */
interface SameColumns {
  meshes: readonly threeTypes.Mesh[];
  sizes: Map<string, number>;
  each: Map<string, number>[];
  cell: number;
}

/**
 * `sweptMergeReference` without a geometry a mesh. The street holds some thousands of small meshes: the reference clones, transforms, unindexes
 * and bounds each (a geometry and four arrays a mesh) and merges the lot again, 0.3 s of the boot. Here each mesh's triangles are written in the
 * root's frame, apart, into one array an attribute; the cells (the middles of the boxes of those vertices, as `computeBoundingSphere`) put the
 * meshes in pieces in bearing order, and the pieces are copied into their places. The same numbers: Three's own `applyMatrix4` and
 * `applyNormalMatrix` on each point.
 */
export function sweptMerge(
  root: threeTypes.Object3D,
  mats: readonly threeTypes.Material[],
  { cell = CELL, keep = [] }: MergeOptions = {},
): Sweep[] {
  root.updateMatrixWorld(true);
  const out: Sweep[] = [];
  for (const mat of mats) {
    const meshes = meshesOn(root, mat);
    // (one mesh is not a merge)
    if (meshes.length < 2) {
      continue;
    }
    const columns = sharedColumns(meshes, keep);
    if (columns) {
      out.push(fastMerge(root, mat, { meshes, cell, ...columns }));
    } else {
      out.push(...sweptMergeReference(root, [mat], { cell, keep }));
    }
  }
  return out;
}
