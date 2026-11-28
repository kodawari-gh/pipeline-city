// The Swiss mains plug and the outline of the socket it goes into (plugs3d.ts).
import { CylinderGeometry, Group, Mesh, Shape } from 'three';
import type * as threeTypes from 'three';
import { place, SEG } from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { boxes, loft, relief } from './plugkit3d';
import { MM, bootScale } from './plugspec3d';

/**
 * The Swiss socket (SN 441011 type 13, for the earthed plug of type 12, "type J") as a flush one shows it, in mm round the middle of its recess (x across,
 * y toward the live and neutral holes): a rounded hexagon pointing sideways, 39 x 22.1 and 13 deep (traced from a photo of a real one: its corners are cut
 * by `round` mm along each edge, the tips 1.4, the others 3.6). The holes are 4.6 across (the pins 4): the live and the neutral one 19 apart on the line
 * `ln`, a hair under the middle, the earth one 5 mm under that line.
 */
export const T13 = {
  hex: [
    [-9, 11.05],
    [9, 11.05],
    [20, 0],
    [9, -11.05],
    [-9, -11.05],
    [-20, 0],
  ],
  round: [3.6, 3.6, 1.4, 3.6, 3.6, 1.4],
  hole: 4.6,
  pitch: 19,
  earth: 5,
  ln: -0.55,
  deep: 13,
} as const;

type Corner = readonly [number, number];

/** The point `d` along the edge from the corner `p` toward `to`. */
function along(p: Corner, to: Corner, d: number): Corner {
  const len = Math.hypot(to[0] - p[0], to[1] - p[1]),
    cut = Math.min(d, len * 0.45);
  return [p[0] + ((to[0] - p[0]) / len) * cut, p[1] + ((to[1] - p[1]) / len) * cut];
}

/** A closed outline through the corners `pts`, each corner cut by a curve that starts `radius` along its two edges (at most 45 percent of one). */
function roundedPoly(pts: readonly Corner[], radius: readonly number[], seg: number): [number, number][] {
  const out: [number, number][] = [];
  for (const [i, p] of pts.entries()) {
    const r = radius[i] ?? 0,
      A = along(p, pts.at(i - 1) ?? p, r),
      C = along(p, pts[(i + 1) % pts.length] ?? p, r);
    for (let s = 0; s <= seg; s++) {
      const t = s / seg,
        u = 1 - t;
      out.push([u * u * A[0] + 2 * u * t * p[0] + t * t * C[0], u * u * A[1] + 2 * u * t * p[1] + t * t * C[1]]);
    }
  }
  return out;
}

/** The recess's outline (`T13.hex`) drawn in by `inset` mm all round, as mm points round the middle: the socket's own, and a plug's head that goes into it. */
export function lozenge(inset = 0, seg = 4): [number, number][] {
  const sx = 1 - inset / 20,
    sy = 1 - inset / 11.05;
  return roundedPoly(
    T13.hex.map(([x, y]) => [x * sx, y * sy] as const),
    T13.round.map((r) => Math.max(0.5, r - inset)),
    seg,
  );
}

/**
 * A Swiss mains plug's real size (mm), type 12: three round pins 4 across and 19 long on the head's front, the live and the neutral one 19 apart with the root
 * 8.5 mm of each in an insulating sleeve, the earth pin 5 mm under their line with a short collar (a plain nickel pin). The head is the rounded hexagon of the
 * recess (`lozenge`, 0.6 under it) and goes 12.5 into it; the shoulder behind (3 long, 0.6 over the recess: the pinwheel's recesses stand 3 apart, so a
 * plug is no wider than its own); then the grip, drawn in to half its size over 29 with eight ribs across both broad faces, and the ribbed strain relief
 * down to the cord (the last 20); 52 out of the socket to the cord's end. The plug's origin is the middle of its head, at the socket's mouth.
 */
export const SWISS = {
  pin: { d: 4, l: 19, sleeve: 8.5, collar: 6.2, collarL: 2.4 },
  head: { l: 12.5, fit: 0.6, roll: 0.8 },
  shoulder: { out: 0.6, l: 3 },
  grip: { scale: 0.5, ribs: 8 },
  relief: 20,
  l: 52,
} as const;
/** The grip's height where it ends (the hexagon's 22 drawn in), for the share of it the cord takes. */
const SWISS_GRIP_H = 22 * SWISS.grip.scale;

/** A mains plug for one socket: `k` units a mm, the cord's radius and the plug's colour. */
export interface SwissFit {
  k: number;
  cable: number;
  tone: number;
}
export const swissReal = (cable: number, tone: number, k: number = MM): SwissFit => ({ k, cable, tone });
const swissScale = (f: SwissFit): number => bootScale(f.k, f.cable, { h: SWISS_GRIP_H, share: 0.55 });
export const swissLength = (f: SwissFit): number => SWISS.l * swissScale(f);
/** How far a Swiss plug is drawn out of its mouth when it lines up to go in: its head and its pins clear of the recess and of the holes in its floor. */
export const swissEngage = (k: number): number => Math.ceil((SWISS.head.l + SWISS.pin.l + 1) * k);

/** The recess's outline `inset` mm in, as a shape of `k` units a mm (a plug's head, a socket's mouth). */
function lozengeShape(k: number, inset = 0, seg: number = SEG.plug): Shape {
  const s = new Shape();
  for (const [i, [x, y]] of lozenge(inset, seg).entries()) {
    if (i === 0) {
      s.moveTo(x * k, y * k);
    } else {
      s.lineTo(x * k, y * k);
    }
  }
  s.closePath();
  return s;
}

/** The pins from the head's front face (`zb`): live and neutral over the middle with a sleeve on the root of each, the earth pin under it with its collar. */
function pins(g: Group, k: number, zb: number): void {
  const pin = mat(0xb9_ba_bf, { metalness: 0.9, roughness: 0.25 }),
    sleeve = mat(0x05_06_08, { roughness: 0.6 }),
    P = SWISS.pin,
    rp = (P.d / 2) * k;
  // (a rod along z at (x, y) mm, from z0 into the head's front)
  const rod = (
    [x, y]: Corner,
    { z0, r }: { z0: number; r: number },
    m: threeTypes.Material,
  ): ReturnType<typeof place> => {
    const z1 = zb + 0.5 * k,
      round = new CylinderGeometry(r, r, z1 - z0, SEG.part).rotateX(Math.PI / 2),
      o = new Mesh(round, m);
    o.position.set(x * k, y * k, (z0 + z1) / 2);
    return place(o);
  };
  const yl = T13.ln,
    ye = T13.ln - T13.earth,
    tip = zb - P.l * k;
  for (const s of [-1, 1]) {
    const at: Corner = [(s * T13.pitch) / 2, yl];
    g.add(rod(at, { z0: tip, r: rp }, pin), rod(at, { z0: zb - P.sleeve * k, r: rp * 1.2 }, sleeve));
  }
  g.add(rod([0, ye], { z0: tip, r: rp }, pin), rod([0, ye], { z0: zb - P.collarL * k, r: (P.collar / 2) * k }, sleeve));
}

/** The ribs across both broad faces of the grip (`zg` to `z2`, drawn in to `end`), along the flat of each (the corners are rounded). */
function gripRibs(
  k: number,
  { zg, z2, end }: { zg: number; z2: number; end: number },
): { x: number; y: number; z: number; sx: number; sy: number; sz: number }[] {
  const G = SWISS.grip,
    [[, hh]] = T13.hex,
    half = (z: number): number => (hh - 0.2) * (1 - (1 - end) * ((z - zg) / (z2 - zg))) * k,
    ribs = [];
  for (let i = 0; i < G.ribs; i++) {
    const z = zg + ((i + 0.8) / (G.ribs + 0.3)) * (z2 - zg),
      s = half(z) / (hh * k);
    for (const side of [-1, 1]) {
      ribs.push({ x: 0, y: side * (half(z) + 0.05 * k), z, sx: 9 * k * s, sy: 0.7 * k, sz: 1.1 * k });
    }
  }
  return ribs;
}

/**
 * A Swiss plug (type 12): the three pins (sleeved at their roots, the earth one with a collar), the head with its edge rolled, the shoulder, the grip
 * with a rib across each broad face, the ribbed strain relief. Its pins go in along -z; the earth pin and the keyed side are at -y, the live and the
 * neutral pin across x (`T13`: they stand over the head's middle, the earth pin under it).
 */
export function swissPlug(f: SwissFit): { body: Group; l: number } {
  const { k, cable } = f,
    b = swissScale(f),
    l = SWISS.l * b,
    g = new Group();
  const shell = mat(f.tone, { roughness: 0.55 }),
    H = SWISS.head,
    S = SWISS.shoulder,
    zs = -l,
    zb = zs - H.l * k;
  pins(g, k, zb);
  // the head: the recess's outline, a hair in, its front edge rolled, to the mouth (its end under the shoulder)
  const head = { sx: 1, sy: 1, z0: zb, z1: zs + S.l * k * 0.5, bev: H.roll * k };
  g.add(loft(lozengeShape(k, H.fit + H.roll), head, shell));
  // the shoulder, a hair over the recess's outline; then the grip, its outline a little in, drawn in further over its length (more when the cord is thick:
  // the boot grows to it)
  const z2 = zs + (SWISS.l - SWISS.relief) * b,
    zg = zs + S.l * k,
    end = Math.min(0.95, (SWISS.grip.scale * b) / k),
    roll1 = 0.9,
    roll2 = 1.4;
  g.add(loft(lozengeShape(k, roll1 - S.out), { sx: 1, sy: 1, z0: zs, z1: zg + 0.5 * k, bev: roll1 * k }, shell));
  g.add(loft(lozengeShape(k, roll2 + 0.2), { sx: end, sy: end, z0: zg, z1: z2, bev: roll2 * k }, shell));
  g.add(boxes(shell, gripRibs(k, { zg, z2, end })));
  // the ribbed strain relief down to the cord
  const r1 = cable + 0.35 * b,
    r0 = Math.max(r1 + 0.3 * b, Math.min(4.6 * b, cable + 1.6 * b));
  g.add(relief({ z0: z2 - 0.6 * b, z1: 0, r0, r1, pitch: 2 * b, rib: 0.28 * b }, shell));
  return { body: g, l };
}
