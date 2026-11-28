// A sleeved cable's skin over settled points (rope.ts): one geometry for a lead's strands, a ring of vertices at each sample, the arc length in
// the texture's u so a weave keeps its pitch on every strand. A rope's straight lead out of a plug is longer than its other segments, and a
// Catmull-Rom curve overshoots past an uneven spacing into a hook: the long segments are split first, and the curve is centripetal (it never
// loops on what unevenness is left). The rings follow a parallel-transported frame
// from the first end, so the weave does not roll along a bend and does not swim where that end stays put. Each end is capped (a strand is
// solid, not a hollow tube). `update` writes the vertices in place: a held cable re-skins every frame without a new geometry.
import { BufferAttribute, BufferGeometry } from 'three';
import type { V3 } from './rope';
import { sleeveFaces } from './sleevefaces';

/** Weave tiles round a sleeve; a tile runs `2π / WRAP` radii along it, so it is square on the surface. */
const WRAP = 4;
const WEAVE = (2 * Math.PI) / WRAP;
/** Catmull-Rom points between two settled points, before the strand is resampled evenly along its length. */
const SUB = 4;

/** `p` with each long segment (a plug's straight lead) split to the typical one: evenly spaced, a curve keeps the lead straight into its bend. */
function spread(p: readonly V3[]): readonly V3[] {
  const l = p.slice(1).map((q, i) => Math.hypot(q[0] - p[i]![0], q[1] - p[i]![1], q[2] - p[i]![2])),
    typical = [...l].sort((a, b) => a - b)[l.length >> 1]!;
  if (!(typical > 0) || l.every((x) => x < typical * 1.5)) {
    return p;
  }
  const out: V3[] = [p[0]!];
  l.forEach((x, i) => {
    const a = p[i]!,
      b = p[i + 1]!,
      k = Math.max(1, Math.round(x / typical));
    for (let f = 1; f <= k; f++) {
      out.push([a[0] + ((b[0] - a[0]) * f) / k, a[1] + ((b[1] - a[1]) * f) / k, a[2] + ((b[2] - a[2]) * f) / k]);
    }
  });
  return out;
}

type Vec = [number, number, number];

/** A dense curve through a strand's points: its `m` points (`d`) and the length along it to each (`L`). */
interface Dense {
  d: Float64Array;
  L: Float64Array;
  m: number;
}

/** A ring of a strand: its first vertex, the offset of its sample in the even path, and the weave's u there. */
interface Ring {
  at: number;
  mid: number;
  u: number;
}

/** The knot span from `a` to `b`: the square root of the chord. */
const gap = (a: V3, b: V3) => Math.max(1e-3, Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])));

/** The point past `end`, away from `next`: the curve's ends are reflected, so it leaves each along its first segment. */
const reflect = (end: V3, next: V3): V3 => [2 * end[0] - next[0], 2 * end[1] - next[1], 2 * end[2] - next[2]];

/** The SUB points of the centripetal Catmull-Rom span from p1 to p2, written into `d` from `at`. */
function span(d: Float64Array, at: number, [p0, p1, p2, p3]: readonly [V3, V3, V3, V3]): void {
  // the knot spans (the square root of each chord) and the tangents at p1 and p2 over this span (Barry-Goldman)
  const d0 = gap(p0, p1),
    d1 = gap(p1, p2),
    d2 = gap(p2, p3);
  for (let k = 0; k < SUB; k++) {
    const t = k / SUB,
      t2 = t * t,
      t3 = t2 * t,
      o = at + k * 3;
    const h00 = 2 * t3 - 3 * t2 + 1,
      h10 = t3 - 2 * t2 + t,
      h01 = 3 * t2 - 2 * t3,
      h11 = t3 - t2;
    for (let j = 0; j < 3; j++) {
      const m1 = d1 * ((p1[j]! - p0[j]!) / d0 - (p2[j]! - p0[j]!) / (d0 + d1) + (p2[j]! - p1[j]!) / d1);
      const m2 = d1 * ((p2[j]! - p1[j]!) / d1 - (p3[j]! - p1[j]!) / (d1 + d2) + (p3[j]! - p2[j]!) / d2);
      d[o + j] = h00 * p1[j]! + h10 * m1 + h01 * p2[j]! + h11 * m2;
    }
  }
}

/** The curve through the points `p` into `d`, which has room for it. */
function densify(d: Float64Array, p: readonly V3[]): void {
  for (let i = 0; i + 1 < p.length; i++) {
    const p1 = p[i]!,
      p2 = p[i + 1]!;
    const p0 = i > 0 ? p[i - 1]! : reflect(p1, p2);
    const p3 = i + 2 < p.length ? p[i + 2]! : reflect(p2, p1);
    span(d, i * SUB * 3, [p0, p1, p2, p3]);
  }
  const last = (p.length - 1) * SUB * 3;
  [d[last], d[last + 1], d[last + 2]] = p.at(-1)!;
}

/** The length along the curve to each of its points. */
function measure({ d, L, m }: Dense): void {
  L[0] = 0;
  for (let i = 1; i < m; i++) {
    L[i] =
      L[i - 1]! + Math.hypot(d[i * 3]! - d[i * 3 - 3]!, d[i * 3 + 1]! - d[i * 3 - 2]!, d[i * 3 + 2]! - d[i * 3 - 1]!);
  }
}

/** `S + 1` points evenly along the length of the curve, into `e`; returns that length. */
function resample({ d, L, m }: Dense, S: number, e: Float64Array): number {
  const total = L[m - 1]!;
  for (let i = 0, q = 0; i <= S; i++) {
    const want = (total * i) / S;
    while (q + 2 < m && L[q + 1]! < want) {
      q++;
    }
    const chord = L[q + 1]! - L[q]! || 1,
      f = Math.min(1, Math.max(0, (want - L[q]!) / chord));
    for (let j = 0; j < 3; j++) {
      e[i * 3 + j] = d[q * 3 + j]! + (d[q * 3 + 3 + j]! - d[q * 3 + j]!) * f;
    }
  }
  return total;
}

/** The unit tangent at sample `i` of the path `e`, from the samples on both sides, into `t`. */
function tangent(e: Float64Array, i: number, t: Vec): void {
  const a = Math.max(0, i - 1),
    b = Math.min(e.length / 3 - 1, i + 1);
  const tx = e[b * 3]! - e[a * 3]!,
    ty = e[b * 3 + 1]! - e[a * 3 + 1]!,
    tz = e[b * 3 + 2]! - e[a * 3 + 2]!;
  const tl = Math.hypot(tx, ty, tz) || 1;
  t[0] = tx / tl;
  t[1] = ty / tl;
  t[2] = tz / tl;
}

/** The world axis least along the tangent: the first normal, before it is made square to it. */
function leastAxis([tx, ty, tz]: Vec): Vec {
  const ax = Math.abs(tx),
    ay = Math.abs(ty),
    az = Math.abs(tz);
  if (ax <= ay && ax <= az) {
    return [1, 0, 0];
  }
  return ay <= az ? [0, 1, 0] : [0, 0, 1];
}

/** `n` made square to the unit tangent `t`, of unit length. */
function square(n: Vec, [tx, ty, tz]: Vec): void {
  const dt = n[0] * tx + n[1] * ty + n[2] * tz;
  n[0] -= tx * dt;
  n[1] -= ty * dt;
  n[2] -= tz * dt;
  const nl = Math.hypot(n[0], n[1], n[2]) || 1;
  n[0] /= nl;
  n[1] /= nl;
  n[2] /= nl;
}

const cross = ([ax, ay, az]: Vec, [bx, by, bz]: Vec): Vec => [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];

/** How finely a sleeve is meshed: segments along each strand and round it. */
interface SleeveMesh {
  samples?: number;
  radial?: number;
}

export class Sleeve {
  readonly geometry = new BufferGeometry();
  readonly samples: number;
  readonly radial: number;
  private pos: Float32Array;
  private nrm: Float32Array;
  private uv: Float32Array;
  private ring: number;
  // scratch for one strand: the dense curve, its lengths and the even samples
  private dense: Float64Array = new Float64Array(0);
  private lens: Float64Array = new Float64Array(0);
  private even: Float64Array;

  /** `strands` paths, each skinned `r` thick, with `samples` segments along and `radial` round. */
  constructor(
    readonly strands: number,
    readonly r: number,
    { samples = 48, radial = 12 }: SleeveMesh = {},
  ) {
    this.samples = samples;
    this.radial = radial;
    // each strand's rings, then (after all of them) each strand's two caps: a centre and a ring each
    this.ring = radial + 1;
    const { ring } = this,
      n = strands * (samples + 1) * ring + strands * 2 * (ring + 1);
    this.pos = new Float32Array(n * 3);
    this.nrm = new Float32Array(n * 3);
    this.uv = new Float32Array(n * 2);
    this.even = new Float64Array((samples + 1) * 3);
    const idx = new (n > 65_535 ? Uint32Array : Uint16Array)(strands * (samples * radial * 6 + 2 * radial * 3));
    sleeveFaces(idx, { strands, samples, radial });
    this.geometry.setIndex(new BufferAttribute(idx, 1));
    this.geometry.setAttribute('position', new BufferAttribute(this.pos, 3));
    this.geometry.setAttribute('normal', new BufferAttribute(this.nrm, 3));
    this.geometry.setAttribute('uv', new BufferAttribute(this.uv, 2));
  }

  /** Skin each strand along its points (at least two each; a missing strand keeps its last skin). */
  update(paths: readonly (readonly V3[])[]): void {
    for (let s = 0; s < Math.min(this.strands, paths.length); s++) {
      if (paths[s]!.length >= 2) {
        this.strand(s, paths[s]!);
      }
    }
    for (const name of ['position', 'normal', 'uv']) {
      this.geometry.getAttribute(name).needsUpdate = true;
    }
    this.geometry.computeBoundingSphere();
  }

  private strand(s: number, path: readonly V3[]) {
    const p = spread(path);
    // a dense centripetal Catmull-Rom curve through the points (the ends reflected, so the curve leaves each along its first segment), then
    // samples evenly along its length
    const m = (p.length - 1) * SUB + 1;
    if (this.dense.length < m * 3) {
      this.dense = new Float64Array(m * 3);
      this.lens = new Float64Array(m);
    }
    const curve = { d: this.dense, L: this.lens, m };
    densify(curve.d, p);
    measure(curve);
    this.skin(s, resample(curve, this.samples, this.even));
  }

  /** The rings round the even samples of strand `s`, `total` long, and a cap on each end. */
  private skin(s: number, total: number) {
    const { samples: S, ring, even: e } = this,
      base = s * (S + 1) * ring,
      t: Vec = [0, 0, 0];
    // the frame: the tangent, and a normal carried from the first end (projected off each new tangent)
    tangent(e, 0, t);
    const n = leastAxis(t);
    for (let i = 0; i <= S; i++) {
      tangent(e, i, t);
      square(n, t);
      const at = { at: base + i * ring, mid: i * 3, u: (total * i) / S / (this.r * WEAVE) };
      this.skinRing(at, n, cross(t, n));
      if (i === 0 || i === S) {
        // the first end's cap faces back along the strand, the last end's on along it
        this.cap(s * 2 + (i ? 1 : 0), at, i ? t : [-t[0], -t[1], -t[2]]);
      }
    }
  }

  /** The ring of vertices round the sample at `mid`, in the frame of the normal `n` and the binormal `b`. */
  private skinRing({ at, mid, u }: Ring, n: Vec, b: Vec) {
    const { r, radial: R, even: e } = this;
    for (let j = 0; j <= R; j++) {
      const th = (j / R) * Math.PI * 2,
        c = Math.cos(th),
        sn = Math.sin(th),
        v = at + j;
      const ox = c * n[0] + sn * b[0],
        oy = c * n[1] + sn * b[1],
        oz = c * n[2] + sn * b[2];
      this.nrm[v * 3] = ox;
      this.nrm[v * 3 + 1] = oy;
      this.nrm[v * 3 + 2] = oz;
      this.pos[v * 3] = e[mid]! + ox * r;
      this.pos[v * 3 + 1] = e[mid + 1]! + oy * r;
      this.pos[v * 3 + 2] = e[mid + 2]! + oz * r;
      this.uv[v * 2] = u;
      this.uv[v * 2 + 1] = (j / R) * WRAP;
    }
  }

  /** The cap of strand end `end` (two a strand): its centre on the path, its ring on the strand's end ring (`at`), facing `facing`; the weave laid flat on it. */
  private cap(end: number, { at, mid, u }: Ring, [nx, ny, nz]: Vec) {
    const { ring } = this,
      c = this.strands * (this.samples + 1) * ring + end * (ring + 1),
      P = this.pos,
      N = this.nrm,
      U = this.uv;
    for (let j = -1; j < ring; j++) {
      const v = c + 1 + j,
        src = at + j,
        th = (j / this.radial) * Math.PI * 2;
      if (j < 0) {
        P[v * 3] = this.even[mid]!;
        P[v * 3 + 1] = this.even[mid + 1]!;
        P[v * 3 + 2] = this.even[mid + 2]!;
        U[v * 2] = u;
        U[v * 2 + 1] = 0;
      } else {
        P[v * 3] = P[src * 3]!;
        P[v * 3 + 1] = P[src * 3 + 1]!;
        P[v * 3 + 2] = P[src * 3 + 2]!;
        U[v * 2] = u + Math.cos(th) / WEAVE;
        U[v * 2 + 1] = Math.sin(th) / WEAVE;
      }
      N[v * 3] = nx;
      N[v * 3 + 1] = ny;
      N[v * 3 + 2] = nz;
    }
  }
}
