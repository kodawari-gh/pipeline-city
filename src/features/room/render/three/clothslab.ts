// A slab of cloth on a surface over a grid (the duvet and the bed's runner), and the grid's lines.
/* oxlint-disable typescript/no-non-null-assertion -- every index comes from the grid's own size, so it is in range */
import { BufferGeometry, Float32BufferAttribute, Mesh } from 'three';
import { place } from '@/core/render/three/geometry';
import type * as contactTypes from '@/core/render/three/contact';
import type { ClothPt } from './bedding3d';
import type * as threeTypes from 'three';

/**
 * A cloth slab's shape: its underside on `surf` over the flat cover's grid (`us` across, `vs` along: denser where it bends), its top out by
 * `thick` along the normal. The UVs are the flat cover's (`tile` units a repeat), so its weave never stretches.
 */
export interface ClothSlab {
  surf: (u: number, v: number) => ClothPt;
  us: readonly number[];
  vs: readonly number[];
  thick: (u: number, v: number) => number;
  tile: number;
}

/** The grid's points: the underside's and, out by the thickness, the top's; a row (`u`) after the other (`v`). */
interface Sides {
  under: contactTypes.V3[];
  over: contactTypes.V3[];
}

/** The slab's geometry as it grows. */
interface Buffers {
  pos: number[];
  uv: number[];
  idx: number[];
  tile: number;
}

function put(buf: Buffers, q: contactTypes.V3, [a, b]: readonly [number, number]): void {
  buf.pos.push(q[0], q[1], q[2]);
  buf.uv.push(a / buf.tile, b / buf.tile);
}

function sidesOf({ surf, us, vs, thick }: ClothSlab): Sides {
  const under: contactTypes.V3[] = [],
    over: contactTypes.V3[] = [];
  for (const v of vs) {
    for (const u of us) {
      const { p, n } = surf(u, v),
        t = thick(u, v);
      under.push(p);
      over.push([p[0] + n[0] * t, p[1] + n[1] * t, p[2] + n[2] * t]);
    }
  }
  return { under, over };
}

/** One face of the slab over the whole grid: the top (facing out), or flipped, the underside (facing in). */
function addFace(buf: Buffers, { us, vs }: ClothSlab, { src, flip }: { src: contactTypes.V3[]; flip: boolean }): void {
  const nu = us.length,
    nv = vs.length,
    base = buf.pos.length / 3;
  for (let k = 0; k < nu * nv; k++) {
    put(buf, src[k]!, [us[k % nu]!, vs[Math.floor(k / nu)]!]);
  }
  for (let j = 0; j + 1 < nv; j++) {
    for (let i = 0; i + 1 < nu; i++) {
      const a = base + j * nu + i,
        b = a + 1,
        c = a + nu,
        e = c + 1;
      buf.idx.push(...(flip ? [a, b, c, b, e, c] : [a, c, b, b, c, e]));
    }
  }
}

/** The grid's border points, walked round. */
function borderRing(nu: number, nv: number): [number, number][] {
  return [
    ...Array.from({ length: nu }, (_, i): [number, number] => [i, 0]),
    ...Array.from({ length: nv - 1 }, (_, j): [number, number] => [nu - 1, j + 1]),
    ...Array.from({ length: nu - 1 }, (_, i): [number, number] => [nu - 2 - i, nv - 1]),
    ...Array.from({ length: nv - 2 }, (_, j): [number, number] => [0, nv - 2 - j]),
  ];
}

/** The border: each point's underside, its top, and between them a point out by half the thickness (a rounded edge). */
function addRim(buf: Buffers, { us, vs }: ClothSlab, { under, over }: Sides): void {
  const nu = us.length,
    nv = vs.length,
    ring = borderRing(nu, nv),
    rim = buf.pos.length / 3,
    L = ring.length;
  for (const [k, [i, j]] of ring.entries()) {
    const lo = under[j * nu + i]!,
      hi = over[j * nu + i]!;
    // one step in from the rim
    const ii = Math.min(Math.max(i, 1), nu - 2),
      jj = Math.min(Math.max(j, 1), nv - 2),
      inner = under[jj * nu + ii]!;
    const o = [lo[0] - inner[0], lo[1] - inner[1], lo[2] - inner[2]],
      ol = Math.hypot(o[0]!, o[1]!, o[2]!) || 1;
    const half = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2;
    put(buf, lo, [us[i]!, vs[j]!]);
    const mid = (c: 0 | 1 | 2) => (lo[c] + hi[c]) / 2 + (o[c]! / ol) * half;
    put(buf, [mid(0), mid(1), mid(2)], [us[i]! + half, vs[j]! + half]);
    put(buf, hi, [us[i]! + 2 * half, vs[j]! + 2 * half]);
    const a = rim + k * 3,
      b = rim + ((k + 1) % L) * 3;
    buf.idx.push(a, a + 1, b, b, a + 1, b + 1, a + 1, a + 2, b + 1, b + 1, a + 2, b + 2);
  }
}

/** A slab of cloth (`ClothSlab`), its border closed by a rounded edge. */
export function slab(cloth: ClothSlab, m: threeTypes.Material): Mesh {
  const sides = sidesOf(cloth);
  const buf: Buffers = { pos: [], uv: [], idx: [], tile: cloth.tile };
  addFace(buf, cloth, { src: sides.over, flip: false });
  addFace(buf, cloth, { src: sides.under, flip: true });
  addRim(buf, cloth, sides);
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(buf.pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(buf.uv, 2));
  g.setIndex(buf.idx);
  g.computeVertexNormals();
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return place(new Mesh(g, m));
}

/**
 * Breaks from the span's start to its end, `coarse` apart, `fine` apart inside each of the `zones` (where the cloth bends).
 */
export function breaks(
  [a, b]: readonly [number, number],
  { coarse, fine }: { coarse: number; fine: number },
  zones: readonly (readonly [number, number])[],
): number[] {
  const out = [a];
  for (let x = a; x < b - 1;) {
    x = Math.min(b, x + (zones.some(([lo, hi]) => x >= lo - 1 && x < hi) ? fine : coarse));
    out.push(x);
  }
  return out;
}
