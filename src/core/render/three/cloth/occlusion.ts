// Baked ambient occlusion for a cloth as it lies (docs/render/cloth.md): how open each point is, on each of its two sides, to rays cast a short
// way out. The cloth's own triangles (a fold, a layer over another) and the solid it lies on (the chair under it) block them, so the creases
// and the cloth where it touches darken in the game. Pure maths.
import { num } from './num';
import { triangleEdges, triangleGrid, walkGrid } from './raygrid';
import type * as raygridTypes from './raygrid';
import type { Sdf } from './solid';

/** The points to see from: `pos` and `nrm` hold three values a point, `weld` the welded id of each point. */
export interface AoMesh {
  pos: Float32Array;
  nrm: Float32Array;
  tris: Uint32Array;
  weld: Int32Array;
}

/** How the rays are cast (`occlusion`). */
export interface AoRays {
  solid: Sdf;
  /** Rays a side. */
  rays: number;
  /** How far a ray goes, mm. */
  reach: number;
  /** Cloth nearer than this does not block. */
  skin?: number;
  /** Only the first `cast` points are cast. */
  cast?: number;
  /** A point marked here is seen from its normal's side only. */
  one?: Uint8Array | undefined;
}

/** What every ray of one `occlusion` shares, with the ray being cast. */
interface Casting extends raygridTypes.Cast {
  solid: Sdf;
  dirs: Float64Array;
  reach: number;
}

/** The box of the cast points, grown by `reach`: the grid need only reach as far as a cast ray goes. */
function castBox(pos: Float32Array, cast: number, reach: number): raygridTypes.Box {
  const box: [number, number, number, number, number, number] = [
    Infinity,
    Infinity,
    Infinity,
    -Infinity,
    -Infinity,
    -Infinity,
  ];
  for (let k = 0; k < 3 * cast; k++) {
    box[k % 3] = Math.min(num(box, k % 3), num(pos, k));
    box[3 + (k % 3)] = Math.max(num(box, 3 + (k % 3)), num(pos, k));
  }
  for (let a = 0; a < 3; a++) {
    box[a] = num(box, a) - reach;
    box[3 + a] = num(box, 3 + a) + reach;
  }
  return box;
}

/** Which triangles hold each welded point (by counting sort, as the grid's cells): point `w`'s are `around[at[w]]` to `around[at[w + 1] - 1]`. */
function trianglesAround({ tris, weld }: AoMesh, points: number): { at: Int32Array; around: Int32Array } {
  const at = new Int32Array(points + 1),
    around = new Int32Array(tris.length);
  for (const v of tris) {
    const w = num(weld, v);
    at[w] = num(at, w) + 1;
  }
  for (let p = 0, s = 0; p <= points; p++) {
    s += num(at, p);
    at[p] = s;
  }
  for (const [e, v] of tris.entries()) {
    const w = num(weld, v),
      slot = num(at, w) - 1;
    at[w] = slot;
    around[slot] = Math.trunc(e / 3);
  }
  return { at, around };
}

/** Cosine-weighted directions about +z (Hammersley), three values a ray. */
function hemisphere(rays: number): Float64Array {
  const dirs = new Float64Array(3 * rays);
  for (let k = 0; k < rays; k++) {
    let bits = k,
      rad = 0;
    for (let b = 0.5; bits; bits >>= 1, b /= 2) {
      if (bits & 1) {
        rad += b;
      }
    }
    const u = (k + 0.5) / rays,
      r = Math.sqrt(u),
      phi = 2 * Math.PI * rad;
    dirs[3 * k] = r * Math.cos(phi);
    dirs[3 * k + 1] = r * Math.sin(phi);
    dirs[3 * k + 2] = Math.sqrt(1 - u);
  }
  return dirs;
}

/**
 * A point's frame on one side: the normal out of that side, two axes across it, and the fixed turn about the normal the directions take
 * (cosine and sine).
 */
interface Frame {
  n: [number, number, number];
  t: [number, number, number];
  b: [number, number, number];
  ct: number;
  st: number;
}

function frameAt(nrm: Float32Array, i: number): Frame {
  const k = 3 * i,
    nx = num(nrm, k),
    ny = num(nrm, k + 1),
    nz = num(nrm, k + 2);
  const ax = Math.abs(nx) < 0.9 ? 1 : 0,
    ay = 1 - ax;
  let tx = ay * nz,
    ty = -ax * nz,
    tz = ax * ny - ay * nx;
  const tl = Math.hypot(tx, ty, tz) || 1;
  tx /= tl;
  ty /= tl;
  tz /= tl;
  const turn = (Math.sin(i * 12.9898) * 43_758.5453) % (2 * Math.PI);
  return {
    n: [nx, ny, nz],
    t: [tx, ty, tz],
    b: [ny * tz - nz * ty, nz * tx - nx * tz, nx * ty - ny * tx],
    ct: Math.cos(turn),
    st: Math.sin(turn),
  };
}

/** The frame seen from the other side: the normal turned about. */
const otherSide = (f: Frame): Frame => ({ ...f, n: [-f.n[0], -f.n[1], -f.n[2]] });

/** Aims the casting's ray along direction `q` of the table, turned into the frame. */
function aim({ ray, dirs }: Casting, f: Frame, q: number): void {
  const lx0 = num(dirs, q),
    ly0 = num(dirs, q + 1),
    lz = num(dirs, q + 2),
    lx = lx0 * f.ct - ly0 * f.st,
    ly = lx0 * f.st + ly0 * f.ct;
  ray.dx = lx * f.t[0] + ly * f.b[0] + lz * f.n[0];
  ray.dy = lx * f.t[1] + ly * f.b[1] + lz * f.n[1];
  ray.dz = lx * f.t[2] + ly * f.b[2] + lz * f.n[2];
}

/** Where the ray meets the solid, marching by its distance, or Infinity within the reach. */
function marchSolid({ ray, solid, reach }: Casting): number {
  const { ox, oy, oz, dx, dy, dz } = ray;
  for (let s = 0.5; s < reach;) {
    const f = solid(ox + dx * s, oy + dy * s, oz + dz * s);
    if (f < 0.2) {
      return s;
    }
    s += Math.max(0.5, f * 0.9);
  }
  return Infinity;
}

/** The open share of one side of a point; the ray's origin is already set. */
function openShare(c: Casting, f: Frame): number {
  let shut = 0;
  for (let q = 0; q < c.dirs.length; q += 3) {
    aim(c, f, q);
    const solidHit = marchSolid(c);
    c.id++;
    const hit = walkGrid(c, c.reach, solidHit);
    if (hit < c.reach) {
      shut += 1 - (hit / c.reach) ** 2;
    }
  }
  return 1 - shut / (c.dirs.length / 3);
}

/**
 * Each point's open share on its normal's side and on the other (two values a point; 1 nothing near, 0 shut in), from `rays` cosine-weighted
 * rays a side out to `reach` mm; a hit counts less the farther off it is. A point never blocks itself through the triangles on it (`weld`),
 * nor through cloth nearer than `skin` mm: layers that close are one sheet (the solver keeps layers its `self` apart, but two pressed
 * together can settle in each other's gaps, and their faces would show as dark flecks). Only the first `cast` points are cast (the rest only
 * block: the things round a mesh, `vertexao.ts`). A point marked in `one` is seen from its normal's side only: the other is not cast and
 * stays open.
 */
export function occlusion(mesh: AoMesh, o: AoRays): Float32Array {
  const { pos, nrm, tris, weld } = mesh,
    { solid, rays, reach, skin = 0, cast = pos.length / 3, one } = o;
  const out = new Float32Array(2 * cast),
    grid = triangleGrid(mesh, Math.max(8, reach / 6), castBox(pos, cast, reach));
  const m = tris.length / 3,
    points = pos.length / 3,
    first = new Int32Array(points).fill(-1),
    { at, around } = trianglesAround(mesh, points);
  const c: Casting = {
    grid,
    tri: triangleEdges(mesh),
    ray: { ox: 0, oy: 0, oz: 0, dx: 0, dy: 0, dz: 0 },
    id: 0,
    seen: new Int32Array(m).fill(-1),
    point: 0,
    mine: new Int32Array(m).fill(-1),
    skin,
    solid,
    dirs: hemisphere(rays),
    reach,
  };
  for (let i = 0; i < cast; i++) {
    // welded points lie on one another: the first of them is cast for all
    const w = num(weld, i),
      f0 = num(first, w);
    if (f0 >= 0) {
      out[2 * i] = num(out, 2 * f0);
      out[2 * i + 1] = num(out, 2 * f0 + 1);
      continue;
    }
    first[w] = i;
    c.point = i;
    for (let s = num(at, w), end = num(at, w + 1); s < end; s++) {
      c.mine[num(around, s)] = i;
    }
    const f = frameAt(nrm, i),
      k = 3 * i,
      sides = one && num(one, i) !== 0 ? 1 : 2;
    out[2 * i + 1] = 1;
    for (let side = 0; side < sides; side++) {
      const seen = side ? otherSide(f) : f;
      c.ray.ox = num(pos, k) + 0.3 * seen.n[0];
      c.ray.oy = num(pos, k + 1) + 0.3 * seen.n[1];
      c.ray.oz = num(pos, k + 2) + 0.3 * seen.n[2];
      out[2 * i + side] = openShare(c, seen);
    }
  }
  return out;
}
