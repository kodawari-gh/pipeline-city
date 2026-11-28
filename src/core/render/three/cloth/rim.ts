// The rolled rim of a baked cloth (`bake.ts`): a tube round a free edge, on the cloth's own normal and the edge's run. Pure maths.
import { SEG } from '../geometry';
import { num } from './num';
import type { ClothMesh } from './pattern';
import type { Part } from './recipe';

/** The cloth as it lies, with what the model's vertices are made from. */
export interface Lie {
  m: ClothMesh;
  pos: Float32Array;
  nrm: Float32Array;
  /** The baked occlusion (two values a point), or null with none. */
  ao: Float32Array | null;
  /** Millimetres of flat cloth to one texture tile. */
  tile: number;
}

/** A free edge to roll a rim round: its points, whether it closes, and the rim's radius. */
export interface Rim {
  pts: readonly number[];
  closed: boolean;
  radius: number;
}

/** The rim's cross-section at a point of the edge: where it is, the cloth's normal turned square to the edge's run, and the third axis. */
interface Section {
  c: number;
  n: [number, number, number];
  b: [number, number, number];
}

/** The section at point `c` (its first coordinate's index), the edge running from `a` to `d`. */
function sectionAt({ pos, nrm }: Lie, [a, c, d]: [number, number, number]): Section {
  let tx = num(pos, d) - num(pos, a),
    ty = num(pos, d + 1) - num(pos, a + 1),
    tz = num(pos, d + 2) - num(pos, a + 2);
  const tl = Math.hypot(tx, ty, tz) || 1;
  tx /= tl;
  ty /= tl;
  tz /= tl;
  let nx = num(nrm, c),
    ny = num(nrm, c + 1),
    nz = num(nrm, c + 2);
  const dn = nx * tx + ny * ty + nz * tz;
  nx -= dn * tx;
  ny -= dn * ty;
  nz -= dn * tz;
  const nl = Math.hypot(nx, ny, nz) || 1;
  nx /= nl;
  ny /= nl;
  nz /= nl;
  return { c, n: [nx, ny, nz], b: [ty * nz - tz * ny, tz * nx - tx * nz, tx * ny - ty * nx] };
}

/** A section with the rim's radius there, and how far along the edge it lies (mm). */
type Ring = Section & { radius: number; run: number };

/** One ring of the rim's vertices round a section. */
function addRing(part: Part, { pos, ao, tile }: Lie, { c, n, b, radius, run }: Ring): void {
  const sides = SEG.rimSides;
  // the rim rolls round both sides: their mean occlusion all round
  const shade = ao ? (num(ao, (2 * c) / 3) + num(ao, (2 * c) / 3 + 1)) / 2 : 1;
  for (let s = 0; s <= sides; s++) {
    const ang = (2 * Math.PI * s) / sides,
      cs = Math.cos(ang),
      sn = Math.sin(ang);
    const ox = cs * n[0] + sn * b[0],
      oy = cs * n[1] + sn * b[1],
      oz = cs * n[2] + sn * b[2];
    part.position.push(num(pos, c) + radius * ox, num(pos, c + 1) + radius * oy, num(pos, c + 2) + radius * oz);
    part.normal.push(ox, oy, oz);
    part.uv.push(run / tile, s / sides);
    if (ao) {
      part.ao.push(shade, shade);
    }
  }
}

/** The triangles between each ring and the next, from vertex `k0` on. */
function joinRings(part: Part, k0: number, { pts, closed }: Rim): void {
  const sides = SEG.rimSides,
    L = pts.length,
    segs = closed ? L : L - 1;
  for (let k = 0; k < segs; k++) {
    for (let s = 0; s < sides; s++) {
      const r0 = k0 + k * (sides + 1),
        r1 = k0 + ((k + 1) % L) * (sides + 1);
      part.index.push(r0 + s, r1 + s, r0 + s + 1, r0 + s + 1, r1 + s, r1 + s + 1);
    }
  }
}

/** Adds the rim round one free edge to its material's part. */
export function addRim(part: Part, lie: Lie, rim: Rim): void {
  const { pos } = lie,
    { pts, closed } = rim,
    k0 = part.position.length / 3,
    L = pts.length;
  let run = 0;
  for (let k = 0; k < L; k++) {
    const at = (j: number) => 3 * num(pts, closed ? (j + L) % L : Math.max(0, Math.min(L - 1, j)));
    const c = at(k),
      a = at(k - 1),
      d = at(k + 1);
    const gap = (axis: number) => num(pos, c + axis) - num(pos, a + axis);
    run += k > 0 ? Math.hypot(gap(0), gap(1), gap(2)) : 0;
    addRing(part, lie, { ...sectionAt(lie, [a, c, d]), radius: rim.radius, run });
  }
  joinRings(part, k0, rim);
}
