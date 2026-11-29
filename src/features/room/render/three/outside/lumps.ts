// The leaf lumps of the trees' crowns (`grow.ts` places their clusters): the points they are built from, one geometry for them all, and a
// crown's lumps round its clusters, with their normals bent toward the crown's own and darker inside and under.
import { BufferAttribute, BufferGeometry, IcosahedronGeometry } from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { SEG } from '@/core/render/three/geometry';
import { CURB } from './plan';

export type V3 = [number, number, number];
export const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const lerp = (a: V3, b: V3, t: number): V3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
export const len = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
export const unit = (a: V3): V3 => {
  const full = len(a),
    l = full === 0 ? 1 : full;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const smooth = (a: number, b: number, v: number): number => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** A direction picked evenly over the sphere. */
export function anyDir(r: () => number): V3 {
  const z = r() * 2 - 1,
    a = r() * Math.PI * 2,
    s = Math.sqrt(1 - z * z);
  return [s * Math.cos(a), z, s * Math.sin(a)];
}

/** A unit ball whose vertices are shared, so its lumps shade smooth. */
function unitBall(detail: number): { pos: ArrayLike<number>; idx: Iterable<number> & { length: number } } {
  const g = mergeVertices(new IcosahedronGeometry(1, detail).deleteAttribute('normal').deleteAttribute('uv'));
  return { pos: g.getAttribute('position').array, idx: g.index?.array ?? [] };
}

/** The balls, finer near the window. */
const BALLS = [unitBall(SEG.ballDetail), unitBall(SEG.ballDetailMid), unitBall(SEG.ballDetailFine)] as const;

/** How many sprays of leaves stand on each lump of a near crown. */
const SPRAYS = 3;

/**
 * How a tree is built at its distance from the window, so the triangles follow the pixels: `Sprayed` lumps with sprays and all its wood; `Round`
 * finer bare lumps; `Coarse` coarser ones, and of its wood only the trunk (the crown hides the limbs); `Sparse` also no lump on the small
 * branches, the limbs' lumps grown to fill for them.
 */
export enum Detail {
  Sprayed = 0,
  Round = 1,
  Coarse = 2,
  Sparse = 3,
}

/** A vertex's normal and colour, from its place and its lump's own normal. */
type Shade = (q: V3, n: V3) => [V3, V3];

/** A lump round `p`, `r` across, uneven by `bumps`, on ball `level`; `swing` and `phase` are the wind's. */
interface Lump {
  p: V3;
  r: number;
  bumps: number;
  level: 0 | 1 | 2;
  seed: number;
  shade: Shade;
  swing: number;
  phase: number;
}

const doubled = (a: Float32Array<ArrayBuffer>): Float32Array<ArrayBuffer> => {
  const b = new Float32Array(2 * a.length);
  b.set(a);
  return b;
};

/** The leaf lumps of every crown in one geometry: places, normals (bent toward the crown's), a colour (its green, darker inside), the wind's swing and phase, the lump's own normal (for its outline). */
export class Lumps {
  /** The vertices so far, and how many the arrays hold before they grow. */
  private n = 0;
  private room = 4096;
  private pos = new Float32Array(3 * this.room);
  private nor = new Float32Array(3 * this.room);
  private col = new Float32Array(3 * this.room);
  private wind = new Float32Array(2 * this.room);
  private lump = new Float32Array(3 * this.room);
  private readonly idx: number[] = [];

  private grow(): void {
    this.room *= 2;
    this.pos = doubled(this.pos);
    this.nor = doubled(this.nor);
    this.col = doubled(this.col);
    this.wind = doubled(this.wind);
    this.lump = doubled(this.lump);
  }

  /** Add a lump: its `shade` gives each vertex its normal and colour. */
  add({ p, r, bumps, level, seed, shade, swing, phase }: Lump): void {
    const b = BALLS[level],
      base = this.n,
      fx = 5.1 + (seed % 1.7),
      fy = 4.3 + ((seed * 7) % 1.9),
      fz = 6.2 + ((seed * 3) % 1.3);
    while (base + b.pos.length / 3 > this.room) {
      this.grow();
    }
    const { pos, nor, col, wind, lump } = this;
    for (let i = 0; i < b.pos.length; i += 3) {
      const d: V3 = [b.pos[i] ?? 0, b.pos[i + 1] ?? 0, b.pos[i + 2] ?? 0];
      const k =
        r *
        (1 +
          bumps *
            Math.sin(d[0] * fx + seed) *
            Math.sin(d[1] * fy + seed * 1.3) *
            Math.sin(d[2] * fz + seed * 0.7) *
            2.2);
      const q = add(p, d, k),
        [n, c] = shade(q, d),
        at = base + i / 3;
      pos.set(q, 3 * at);
      nor.set(n, 3 * at);
      col.set(c, 3 * at);
      wind.set([swing, phase], 2 * at);
      lump.set(d, 3 * at);
    }
    this.n += b.pos.length / 3;
    for (const i of b.idx) {
      this.idx.push(base + i);
    }
  }

  /** The vertices and the indices so far, and the vertices' places. */
  get vertices(): number {
    return this.n;
  }
  get indices(): number {
    return this.idx.length;
  }
  get positions(): Float32Array {
    return this.pos;
  }

  geometry(): BufferGeometry {
    const g = new BufferGeometry(),
      at = (a: Float32Array, k: number) => new BufferAttribute(a.slice(0, k * this.n), k);
    g.setAttribute('position', at(this.pos, 3));
    g.setAttribute('normal', at(this.nor, 3));
    g.setAttribute('color', at(this.col, 3));
    g.setAttribute('wind', at(this.wind, 2));
    g.setAttribute('lump', at(this.lump, 3));
    g.setIndex(this.idx);
    return g;
  }
}

/** A cluster of leaves: its middle and radius. */
export interface Cluster {
  p: V3;
  r: number;
  tip?: boolean;
}

/**
 * A crown: its ellipsoid's middle and radii (`o`, `rad`), how uneven its lumps are, its leaves' green, its tree's height and detail, and the
 * tree's draws.
 */
export interface Crown {
  o: V3;
  rad: V3;
  bumps: number;
  tint: V3;
  height: number;
  detail: Detail;
  r: () => number;
}

/** A point of a crown's shade: its normal and colour, `crease` darkening it. */
type CrownShade = (p: V3, d: V3, crease?: number) => [V3, V3];

/**
 * The shade of one cluster's lumps (its own tone and hue): the normals are the ellipsoid's outward ones, bent toward the lump's; dark deep
 * inside, darker under, a lump's underside darker still.
 */
function crownShade({ o, rad, tint }: Crown, { tone, hue }: { tone: number; hue: number }): CrownShade {
  return (p, d, crease = 1) => {
    const q: V3 = [(p[0] - o[0]) / rad[0], (p[1] - o[1]) / rad[1], (p[2] - o[2]) / rad[2]],
      e = len(q);
    const nrm = unit(add(unit([q[0] / rad[0], q[1] / rad[1], q[2] / rad[2]]), d, 0.55));
    const ao =
      (0.35 + 0.65 * smooth(0.3, 1, e)) *
      (0.7 + 0.3 * clamp01(q[1] * 0.5 + 0.5)) *
      (0.8 + 0.2 * (d[1] * 0.5 + 0.5)) *
      tone *
      crease;
    return [nrm, [tint[0] * ao * (1 + hue), tint[1] * ao, tint[2] * ao * (1 - hue)]];
  };
}

/** A cluster being built: how its lumps shade and stir. */
interface Stir {
  shade: CrownShade;
  swing: number;
  phase: number;
}

/** A near cluster's sprays: smaller lumps mostly on the side out of the crown, each dark where it meets its lump. */
function sprays(c: Lumps, k: Cluster, { crown: { o, rad, bumps, r }, stir }: { crown: Crown; stir: Stir }): void {
  const out = unit([(k.p[0] - o[0]) / rad[0], (k.p[1] - o[1]) / rad[1], (k.p[2] - o[2]) / rad[2]]);
  for (let i = 0; i < SPRAYS; i++) {
    const dir = unit(add(anyDir(r), out, 0.8)),
      sr = k.r * (0.34 + r() * 0.18),
      at = add(k.p, dir, k.r * 0.86),
      own = 0.9 + r() * 0.24;
    const shade: Shade = (p, d) => {
      const away = len([p[0] - k.p[0], p[1] - k.p[1], p[2] - k.p[2]]) / k.r;
      return stir.shade(p, d, own * (0.55 + 0.45 * smooth(0.92, 1.28, away)));
    };
    c.add({
      p: at,
      r: sr,
      bumps: bumps * 1.6,
      level: 0,
      seed: r() * 100,
      shade,
      swing: stir.swing * 1.2,
      phase: stir.phase + i * 1.3,
    });
  }
}

/**
 * A crown's lumps, one round each cluster. A near tree's lumps carry sprays, so the mass has creases; a far tree's are bare (`Detail`).
 */
export function crownLumps(c: Lumps, clusters: readonly Cluster[], crown: Crown): void {
  const { bumps, height, detail, r } = crown;
  for (const k of clusters) {
    const phase = r() * 6.28,
      tone = 0.88 + r() * 0.24,
      hue = (r() - 0.5) * 0.16,
      seed = r() * 100;
    const shade = crownShade(crown, { tone, hue });
    const swing = 0.02 + 0.05 * clamp01((k.p[1] - CURB) / height);
    const lump = { p: k.p, r: k.r * 1.02, bumps, seed, swing, phase };
    if (detail === Detail.Sprayed) {
      c.add({ ...lump, level: 1, shade: (p, d) => shade(p, d, 0.72) });
      sprays(c, k, { crown, stir: { shade, swing, phase } });
    } else {
      c.add({ ...lump, level: detail === Detail.Round && k.tip !== true ? 1 : 0, shade });
    }
  }
}
