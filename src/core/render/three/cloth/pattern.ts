// Cloth patterns (docs/render/cloth.md): a garment is flat pieces of cloth, each an outline of named edges in millimetres, and seams that sew
// one piece's edge to another's, as a tailor cuts and sews them. `assemble` meshes each piece into near-even triangles, gives both edges of a
// seam the same number of points, places the pieces in 3D where the solver starts them and works out the rest lengths from the flat pieces.
// Pure maths: no DOM, no Three.

import { dist, pointOf, polyLength, resample } from './polyline';
import type * as polylineTypes from './polyline';
import { meshOutline, sideKey } from './outline';
import { orient } from './orient';
import { num } from './num';

export { meshOutline } from './outline';
export { pointAt, polyLength, resample } from './polyline';
export type { P2 } from './polyline';
export type P3 = [number, number, number];

/** A flat piece: its outline (edges in order round it, each one's last point the next one's first), and where each flat point starts in 3D. */
export interface Piece {
  name: string;
  edges: readonly { name: string; pts: readonly polylineTypes.P2[] }[];
  place: (x: number, y: number) => P3;
  /** A triangle's material by its flat middle: an index into the garment's materials (0 when absent). */
  material?: (x: number, y: number) => number;
}

/** Two edges sewn point to point, `[piece, edge]` each, start to start; `flip` when they run opposite ways (start to end). */
interface Seam {
  a: readonly [string, string];
  b: readonly [string, string];
  flip?: boolean;
}

export interface Garment {
  pieces: readonly Piece[];
  seams: readonly Seam[];
  materials: readonly string[];
}

/** A meshed garment: per point its piece, flat and start positions; the triangles, wound one way over the sewn whole; the constraints. */
export interface ClothMesh {
  n: number;
  /** x, y on its piece (mm). */
  flat: Float64Array;
  /** x, y, z where it starts. */
  start: Float64Array;
  piece: Int32Array;
  tris: Uint32Array;
  /** Each triangle's material. */
  triMat: Uint8Array;
  /** Sewn point pairs (i, j). */
  sewn: Uint32Array;
  /** The point each point welds into: a sewn set shares its smallest index. */
  weld: Int32Array;
  /** Stretch: point pairs along the triangles' sides and their rest lengths. */
  edges: Uint32Array;
  rest: Float64Array;
  /** Bending: the two far corners of each pair of triangles that share a side, and their rest distance. */
  bends: Uint32Array;
  bendRest: Float64Array;
}

/** The mesh while it grows, a piece at a time. */
interface Growing {
  flat: number[];
  start: number[];
  piece: number[];
  tris: number[];
  triMat: number[];
  edges: number[];
  rest: number[];
  bends: number[];
  bendRest: number[];
  /** Each edge's point ids in order, by `piece.edge`. */
  edgePts: Map<string, number[]>;
}

/** One piece meshed flat, and the id its first point takes in the whole. */
interface Meshed {
  pts: polylineTypes.P2[];
  tris: number[];
  base: number;
}

/** Union-find root with path halving. */
function root(up: Int32Array, i: number): number {
  let at = i;
  while (up[at] !== at) {
    up[at] = num(up, num(up, at));
    at = num(up, at);
  }
  return at;
}

/** Files the sides of the triangle [a, b, c] by their two points: [u, v, and the far corner of each triangle on it] (two: a bending pair). */
function addSides(sides: Map<string, number[]>, [a, b, c]: readonly [number, number, number]): void {
  for (const [u, v, w] of [
    [a, b, c],
    [b, c, a],
    [c, a, b],
  ] as const) {
    const k = sideKey(u, v),
      l = sides.get(k);
    if (l) {
      l.push(w);
    } else {
      sides.set(k, [u, v, w]);
    }
  }
}

/** Every sewn edge's step count, by `piece.edge`: a seam's two edges share one, from the longer. */
function seamSteps(g: Garment, h: number): Map<string, number> {
  const byName = new Map(g.pieces.map((p) => [p.name, p]));
  const lengthOf = ([piece, edge]: readonly [string, string]) => {
    const e = byName.get(piece)?.edges.find((x) => x.name === edge);
    if (!e) {
      throw new Error(`no edge ${piece}.${edge}`);
    }
    return polyLength(e.pts);
  };
  const steps = new Map<string, number>();
  for (const s of g.seams) {
    const la = lengthOf(s.a),
      lb = lengthOf(s.b),
      n = Math.max(1, Math.round(Math.max(la, lb) / h));
    for (const k of [s.a.join('.'), s.b.join('.')]) {
      if (steps.has(k)) {
        throw new Error(`edge ${k} in two seams`);
      }
      steps.set(k, n);
    }
  }
  return steps;
}

/** A piece's outline in even steps (a sewn edge takes its seam's count), and where each edge starts in it. */
function outlineOf(p: Piece, steps: ReadonlyMap<string, number>, h: number) {
  const outline: polylineTypes.P2[] = [],
    owned: [string, number, number][] = [];
  for (const e of p.edges) {
    const n = steps.get(`${p.name}.${e.name}`) ?? Math.max(1, Math.round(polyLength(e.pts) / h));
    const r = resample(e.pts, n);
    owned.push([e.name, outline.length, n]);
    outline.push(...r.slice(0, -1));
  }
  return { outline, owned };
}

/** The flat middle of the triangle with these corners. */
function middleOf(pts: readonly polylineTypes.P2[], corners: readonly number[]): [number, number] {
  let x = 0,
    y = 0;
  for (const i of corners) {
    const q = pointOf(pts, i);
    x += q[0] / 3;
    y += q[1] / 3;
  }
  return [x, y];
}

/** Adds a piece's triangles and their materials, then its sides: each once, with its rest length, and a bending pair across it. */
function addTriangles(g: Growing, material: Piece['material'], { pts, tris, base }: Meshed): void {
  const sides = new Map<string, number[]>();
  for (let t = 0; t < tris.length; t += 3) {
    const a = num(tris, t),
      b = num(tris, t + 1),
      c = num(tris, t + 2);
    g.tris.push(base + a, base + b, base + c);
    g.triMat.push(material?.(...middleOf(pts, [a, b, c])) ?? 0);
    addSides(sides, [a, b, c]);
  }
  const far = (l: number[], i: number, j: number) => dist(pointOf(pts, num(l, i)), pointOf(pts, num(l, j)));
  for (const l of sides.values()) {
    g.edges.push(base + num(l, 0), base + num(l, 1));
    g.rest.push(far(l, 0, 1));
    if (l.length === 4) {
      g.bends.push(base + num(l, 2), base + num(l, 3));
      g.bendRest.push(far(l, 2, 3));
    }
  }
}

/** Meshes piece number `pi` and adds it to the whole: its points placed in 3D, its edges' point ids, its triangles. */
function addPiece(
  g: Growing,
  [pi, p]: readonly [number, Piece],
  { steps, h }: { steps: ReadonlyMap<string, number>; h: number },
): void {
  const { outline, owned } = outlineOf(p, steps, h);
  const { pts, tris } = meshOutline(outline, h),
    base = g.flat.length / 2;
  for (const [name, at, n] of owned) {
    const ids: number[] = [];
    for (let k = 0; k <= n; k++) {
      ids.push(base + ((at + k) % outline.length));
    }
    g.edgePts.set(`${p.name}.${name}`, ids);
  }
  for (const [x, y] of pts) {
    g.flat.push(x, y);
    g.start.push(...p.place(x, y));
    g.piece.push(pi);
  }
  addTriangles(g, p.material, { pts, tris, base });
}

/** The seams, point to point: the sewn pairs among `n` points, and the point each point welds into. */
function sew(
  seams: readonly Seam[],
  edgePts: ReadonlyMap<string, number[]>,
  n: number,
): { sewn: number[]; weld: Int32Array } {
  const sewn: number[] = [],
    up = new Int32Array(n).map((_, i) => i);
  const join = (a: number, b: number) => {
    sewn.push(a, b);
    const ra = root(up, a),
      rb = root(up, b);
    if (ra !== rb) {
      up[Math.max(ra, rb)] = Math.min(ra, rb);
    }
  };
  for (const s of seams) {
    const A = edgePts.get(s.a.join('.')) ?? [],
      B = edgePts.get(s.b.join('.')) ?? [],
      k = A.length - 1;
    for (let i = 0; i <= k; i++) {
      join(num(A, i), num(B, s.flip === true ? k - i : i));
    }
  }
  const weld = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    weld[i] = root(up, i);
  }
  return { sewn, weld };
}

/** Mesh and sew a garment at a point spacing of `h` mm. */
export function assemble(g: Garment, h: number): ClothMesh {
  const steps = seamSteps(g, h);
  const grown: Growing = {
    flat: [],
    start: [],
    piece: [],
    tris: [],
    triMat: [],
    edges: [],
    rest: [],
    bends: [],
    bendRest: [],
    edgePts: new Map(),
  };
  for (const entry of g.pieces.entries()) {
    addPiece(grown, entry, { steps, h });
  }
  const n = grown.flat.length / 2,
    S = Float64Array.from(grown.start);
  const { sewn, weld } = sew(g.seams, grown.edgePts, n);
  const T = Uint32Array.from(grown.tris);
  orient(T, weld, S);
  return {
    n,
    flat: Float64Array.from(grown.flat),
    start: S,
    piece: Int32Array.from(grown.piece),
    tris: T,
    triMat: Uint8Array.from(grown.triMat),
    sewn: Uint32Array.from(sewn),
    weld,
    edges: Uint32Array.from(grown.edges),
    rest: Float64Array.from(grown.rest),
    bends: Uint32Array.from(grown.bends),
    bendRest: Float64Array.from(grown.bendRest),
  };
}
