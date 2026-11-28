// A network card's ports (nic3d.ts): the RJ45 jacks, or the 40G card's QSFP+ cages.
import { BoxGeometry } from 'three';
import type * as threeTypes from 'three';
import { instanced, rectBox } from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { outlinePts, wallPt, wallX } from './casekit3d';
import type * as casekit3dTypes from './casekit3d';
import { prismX } from './gpukit3d';
import { CAGE, JACK, JACK_X, jackOf, jacksOf } from './niccopper';
import { MOUTH } from './nicspec3d';
import { MM } from './pcbkit3d';
import { QSFP, qsfpFace, qsfpLamps, qsfpLook } from './qsfp3d';
import type * as qsfp3dTypes from './qsfp3d';
import { jackLamp, springGold, unshadowed } from './rj45jack3d';
import type * as rj45jack3dTypes from './rj45jack3d';

/** A span of a wall across x as its outline (`wallPt` points). */
const spanPts = (s: casekit3dTypes.Span): threeTypes.Vector2[] =>
  outlinePts({ x: s.z0, y: s.y0, w: s.z1 - s.z0, h: s.y1 - s.y0 }, s.r ?? 0);

/** The mouth's outline (`wallPt` points), grown by `e`: the opening, the latch slot on toward the PCB. */
function mouthPts(yc: number, zt: number, e: number): threeTypes.Vector2[] {
  const { w, main, slotW, slot } = MOUTH,
    zm = zt + main,
    zs = zm + slot;
  return [
    wallPt(yc - w / 2 - e, zt - e),
    wallPt(yc + w / 2 + e, zt - e),
    wallPt(yc + w / 2 + e, zm + e),
    wallPt(yc + slotW / 2 + e, zm + e),
    wallPt(yc + slotW / 2 + e, zs + e),
    wallPt(yc - slotW / 2 - e, zs + e),
    wallPt(yc - slotW / 2 - e, zm + e),
    wallPt(yc - w / 2 - e, zm + e),
  ];
}

interface JackMats {
  steel: threeTypes.Material;
  plastic: threeTypes.Material;
  back: threeTypes.Material;
  gold: threeTypes.Material;
  green: threeTypes.MeshStandardMaterial;
  amber: threeTypes.MeshStandardMaterial;
}

/** Where a port stands: its edge at lying `y`, its base on the top face `Z`; `inX`: the bracket's inner face. */
interface PortAt {
  y: number;
  Z: number;
  inX: number;
}

/** The lights' windows either side of the latch slot, clear of the mouth's opening (cut holes that touch break the plate's faces). */
const ledEdges = (y: number): number[] => [y + 0.9 * MM, y + JACK.w - 3.3 * MM];

/** The shield (its front plate with the mouth's and the lights' windows, its walls, its back), the plastic body round the mouth and the insulator at the mouth's end. */
function jackShell(g: threeTypes.Group, M: JackMats, { y, Z }: PortAt): void {
  const { w, h, d } = JACK,
    x0 = JACK_X,
    x1 = x0 + d,
    t = 0.3 * MM,
    yc = y + w / 2,
    zt = Z + MOUTH.base,
    zm = zt + MOUTH.main;
  const outer = spanPts({ y0: y, y1: y + w, z0: Z, z1: Z + h, r: 0.5 * MM }),
    inner = spanPts({ y0: y + t, y1: y + w - t, z0: Z + t, z1: Z + h - t });
  const lz0 = zm + 1.1 * MM,
    lz1 = zm + 2.9 * MM;
  const led = (ly: number): threeTypes.Vector2[] => {
    const e = 0.25 * MM;
    return spanPts({ y0: ly - e, y1: ly + 2.4 * MM + e, z0: lz0 - e, z1: lz1 + e, r: 0.3 * MM });
  };
  const windows = ledEdges(y).map((ly) => led(ly));
  const front = [mouthPts(yc, zt, 0.5 * MM), ...windows];
  g.add(prismX({ x0, x1: x0 + t }, { outline: outer, holes: front }, M.steel));
  g.add(prismX({ x0: x0 + t, x1 }, { outline: outer, holes: [inner] }, M.steel));
  g.add(rectBox({ x: x1 - t, y: y + t, w: t, h: w - 2 * t }, Z + t, Z + h - t, M.steel));
  // (the mouth's inside takes no shadow: deep in it the shadow map would only hide the contacts in its acne, as rj45jack3d's)
  const deep = x0 + 15 * MM;
  const opening = mouthPts(yc, zt, 0);
  const body = prismX({ x0: x0 + t, x1: deep }, { outline: inner, holes: [opening] }, M.plastic);
  g.add(unshadowed(body));
  const end = rectBox({ x: deep, y: y + t, w: x1 - t - deep, h: w - 2 * t }, Z + t, Z + h - t, M.back);
  g.add(unshadowed(end));
}

/** The contacts (spring wires from the mouth's outer edge, sloping in toward the PCB side as they run back) and the lights' pipes, just proud of the body's face. */
function jackContacts(g: threeTypes.Group, M: JackMats, { y, Z }: PortAt): void {
  const x0 = JACK_X,
    t = 0.3 * MM,
    yc = y + JACK.w / 2,
    zt = Z + MOUTH.base,
    zm = zt + MOUTH.main;
  const ax = x0 + 2.5 * MM,
    bx = x0 + 13 * MM,
    az = zt + 0.45 * MM,
    bz = zt + 2.6 * MM,
    len = Math.hypot(bx - ax, bz - az),
    slope = Math.asin((bz - az) / len);
  const wire = new BoxGeometry(len, 0.4 * MM, 0.25 * MM).rotateY(-slope);
  const at = Array.from({ length: 8 }, (_, k) => ({
    x: (ax + bx) / 2,
    y: -(yc + (k - 3.5) * 1.02 * MM),
    z: (az + bz) / 2,
  }));
  const wires = instanced(wire, M.gold, at);
  g.add(unshadowed(wires));
  for (const [k, ly] of ledEdges(y).entries()) {
    const r = { x: x0 + t - 0.15 * MM, y: ly, w: MM, h: 2.4 * MM };
    g.add(rectBox(r, zm + 1.1 * MM, zm + 2.9 * MM, k === 0 ? M.green : M.amber));
  }
}

/** The ground springs bent out of a port's sides (at the heights `zs`), pressing on the bracket's inside round its opening. */
function sideSprings(
  g: threeTypes.Group,
  steel: threeTypes.Material,
  { y, inX, w, zs }: { y: number; inX: number; w: number; zs: number[] },
): void {
  const sx = inX + 0.3 * MM,
    sw = 2 * MM;
  for (const zz of zs) {
    for (const [ya, yb] of [
      [y - 0.5 * MM, y],
      [y + w, y + w + 0.5 * MM],
    ] as const) {
      g.add(rectBox({ x: sx, y: ya, w: sw, h: yb - ya }, zz - 1.2 * MM, zz + 1.2 * MM, steel));
    }
  }
}

/** The ground springs of a jack's sides and outer face, then the shield's stamping: two ribs along its outer face, the folded seam down its back, a latch tab on each side. */
function jackStamping(g: threeTypes.Group, M: JackMats, { y, Z, inX }: PortAt): void {
  const { w, h, d } = JACK,
    x0 = JACK_X,
    x1 = x0 + d,
    z1 = Z + h,
    yc = y + w / 2;
  sideSprings(g, M.steel, { y, inX, w, zs: [Z + h * 0.3, Z + h * 0.72] });
  for (const yy of [y + w * 0.3, y + w * 0.7]) {
    const r = { x: inX + 0.3 * MM, y: yy - 1.2 * MM, w: 2 * MM, h: 2.4 * MM };
    g.add(rectBox(r, z1, z1 + 0.5 * MM, M.steel));
  }
  for (const ry of [y + 3 * MM, y + w - 4.2 * MM]) {
    g.add(rectBox({ x: x0 + 5 * MM, y: ry, w: d - 9 * MM, h: 1.2 * MM }, z1, z1 + 0.18 * MM, M.steel));
  }
  g.add(rectBox({ x: x1, y: yc - 0.4 * MM, w: 0.15 * MM, h: 0.8 * MM }, Z + 0.6 * MM, z1 - 0.6 * MM, M.back));
  for (const [ya, yb] of [
    [y - 0.2 * MM, y],
    [y + w, y + w + 0.2 * MM],
  ] as const) {
    g.add(rectBox({ x: x0 + 9 * MM, y: ya, w: 5 * MM, h: yb - ya }, Z + 3 * MM, Z + 6.5 * MM, M.steel));
  }
}

/** One RJ45 jack on the PCB, tab up, its front at `JACK_X`. */
function jack(g: threeTypes.Group, M: JackMats, at: PortAt): void {
  jackShell(g, M, at);
  jackContacts(g, M, at);
  jackStamping(g, M, at);
}

/**
 * One QSFP+ cage on the PCB, its front at `JACK_X`: the cage (qsfp3d.ts `qsfpFace`: the face plate with its mouth, the walls, the connector at the back), the light pipe's block on it with the
 * port's two lights (`lamps`), and the ground springs.
 */
function cage(
  g: threeTypes.Group,
  at: PortAt,
  look: { Q: qsfp3dTypes.QsfpLook; steel: threeTypes.Material; lamps: rj45jack3dTypes.JackLamps },
): void {
  const { y, Z, inX } = at,
    { w } = CAGE,
    h = QSFP.cage.h * MM,
    span: casekit3dTypes.Span = { y0: y, y1: y + w, z0: Z, z1: Z + h };
  qsfpFace(g, { x: JACK_X, span }, { deep: CAGE.d, look: look.Q });
  qsfpLamps(g, { x: JACK_X, span }, { up: 'z', lamps: look.lamps, look: look.Q, block: true });
  sideSprings(g, look.steel, { y, inX, w, zs: [Z + h * 0.3, Z + h * 0.72] });
}

/**
 * The card's ports into `g`, their edges at `ys`; returns the first port's lights. (The lights are the network's: out until it lights them. The cable goes into the first port, so a second one
 * (the 40G card's) has dark lenses and no lamp.)
 */
export function nicPorts(
  g: threeTypes.Group,
  visual: string,
  { ys, Z, inX, steel }: { ys: number[]; Z: number; inX: number; steel: threeTypes.Material },
): rj45jack3dTypes.JackLamps {
  const M: JackMats = {
    steel,
    plastic: mat(0x13_15_18, { roughness: 0.62 }),
    back: mat(0x2a_2d_32, { roughness: 0.6 }),
    gold: springGold(),
    green: jackLamp(0x5c_ff_9a),
    amber: jackLamp(0xff_c2_47),
  };
  const dark = mat(0x13_15_18, { roughness: 0.3 }),
    spare: JackMats = { ...M, green: dark, amber: dark };
  const lamps: rj45jack3dTypes.JackLamps = { link: M.green, act: M.amber };
  if (visual === 'nic-40g') {
    // (the 40G card's ports are QSFP+ cages: the plug is the end of a 40GBASE-CR4 lead, not an RJ45)
    const Q = qsfpLook(steel),
      off: rj45jack3dTypes.JackLamps = { link: dark, act: dark };
    for (const [k, y] of ys.entries()) {
      cage(g, { y, Z, inX }, { Q, steel, lamps: k === 0 ? lamps : off });
    }
  } else {
    for (const [k, y] of ys.entries()) {
      jack(g, k === 0 ? M : spare, { y, Z, inX });
    }
  }
  return lamps;
}

/** The bracket's plate: the card's first port's edge `y0`, the PCB's top face `Z` the jacks stand on, the plate's faces `x0`, `x1`, its span `s` and finish `m`. */
export interface BracketSpec {
  y0: number;
  Z: number;
  x0: number;
  x1: number;
  s: casekit3dTypes.Span;
  m: threeTypes.Material;
}

/**
 * The NIC's bracket, lying: the plate with each jack's opening, a hair larger than its shield, and vent slots past them, over
 * the PCB's top face and under its underside.
 */
export function nicBracket(visual: string, { y0, Z, x0, x1, s, m }: BracketSpec): ReturnType<typeof wallX> {
  const e = 0.4 * MM,
    ys = jacksOf(visual, y0),
    P = jackOf(visual),
    holes: (casekit3dTypes.Span | threeTypes.Vector2[])[] = ys.map((y) => ({
      y0: y - e,
      y1: y + P.w + e,
      z0: Z - e,
      z1: Z + P.h + e,
      r: 0.7 * MM,
    }));
  const last = ys.at(-1) ?? y0;
  for (let y = last + P.w + 6 * MM; y < s.y1 - 120; y += 64) {
    holes.push(
      { y0: y - 16, y1: y + 16, z0: Z + 70, z1: s.z1 - 70, r: 14 },
      { y0: y - 16, y1: y + 16, z0: s.z0 + 70, z1: Z - 70, r: 14 },
    );
  }
  return wallX(x0, x1, s, holes, m);
}
