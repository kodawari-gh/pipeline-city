// A graphics card's own parts as real ones (docs/PC_PARTS.md), built in card3d's lying pose: x along the card from its bracket, layout y from the
// slot's line (`y0`) to the top edge (`end`), z up off the PCB's face (the 2D art's plane, `Z`). The cooler hangs under the PCB (its underside at
// `Zp`), the backplate lies over it. Standing (card3d's hinge) the top edge faces the glass, the fans face down and the backplate up.
// The cooler (gpucooler3d.ts, gpushroud3d.ts): a chamfered shroud with a raised bezel round each fan, edge lips and gussets with their screws;
// axial fans with a sticker on each hub (the best card's blades tied by a rim ring); an aluminium fin stack at 2 mm pitch behind them, real 6 mm
// heat pipes out of a nickel base over the die, bent into the fins; the light bar and the maker's name on the top edge. The backplate
// (gpuback3d.ts): brushed metal with chamfered corners, a cut-out behind the die with its capacitor array and the X bracket's four spring screws,
// vents over the power stage, the maker's name, the long card's flow-through window. Here: the 8-pin power sockets, keyed 2 x 4 Mini-Fit housings
// on the top edge; the display outputs at their real size through the bracket, an HDMI and three DisplayPorts in their keyed shells.
import { BoxGeometry, Group } from 'three';
import type * as threeTypes from 'three';
import { instanced, rectBox } from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { NIC_BRACKET_X } from '../layout/layout';
import { outlinePts, shapeOf, slab, wallPt } from './casekit3d';
import type * as casekit3dTypes from './casekit3d';
import { SOCKET, prismX, socketsAt } from './gpukit3d';
import { MM } from './pcbkit3d';

/** The card's frame in the lying pose (card3d's `frame`): the PCB's west end and east end, the cooler's east end, the slot's line, the top edge. */
export interface CardFrame {
  x0: number;
  x1: number;
  xe: number;
  y0: number;
  end: number;
}

/** One display output: HDMI or DisplayPort, its centre along the card's height from the slot's line, its shell's width, height and depth. */
interface Output {
  kind: 'hdmi' | 'dp';
  c: number;
  w: number;
  h: number;
  d: number;
}
/** The outputs from the slot's line up, at their real size and pitch (mm): an HDMI, then three DisplayPorts. */
export const OUTPUTS: readonly Output[] = [
  { kind: 'hdmi', c: 14 * MM, w: 15.2 * MM, h: 6 * MM, d: 11.5 * MM },
  ...[34.5, 55, 75.5].map((c): Output => ({ kind: 'dp', c: c * MM, w: 17 * MM, h: 6.2 * MM, d: 15 * MM })),
];
/** How far the outputs' shells stand off the PCB's underside (they sit on it), and how far their mouths stand in behind the bracket's face. */
const OUT_OFF = 2;
export const OUT_IN = 6;
/** The middle of an output's mouth across the card's thickness, under the PCB's underside. */
export const outDepth = (o: Output): number => OUT_OFF + o.h / 2;
/** The top of the bracket's port openings over the slot's line: the vents start past it. */
export const OUT_TOP = Math.max(...OUTPUTS.map((o) => o.c + o.w / 2)) + 1.5 * MM;

interface PinSleeve {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
}

/** The 2 x 4 Mini-Fit pin openings and their tin sleeves, in the housing's frame. */
function socketPins(): { holes: threeTypes.Vector2[][]; sleeves: PinSleeve[] } {
  const holes: threeTypes.Vector2[][] = [],
    sleeves: PinSleeve[] = [];
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 2; j++) {
      const cx = (i - 1.5) * 4.2 * MM,
        cyy = (j - 0.5) * 4.2 * MM,
        a = 3 * MM,
        k = (i + j) % 2 === 1 ? 0.9 * MM : 0;
      holes.push(
        outlinePts({ x: cx - a / 2, y: cyy - a / 2, w: a, h: a }, 0.3 * MM, k > 0 ? [0, 0, k, k] : [0, 0, 0, 0]),
      );
      sleeves.push({ x: cx, y: -cyy, z: -1.6 * MM, sx: a * 0.5, sy: a * 0.5, sz: 0.4 * MM });
    }
  }
  return { holes, sleeves };
}

/** The materials of a power socket: the housing, the dark inside it, the tin sleeves. */
interface SocketMats {
  housing: threeTypes.Material;
  dark: threeTypes.Material;
  tin: threeTypes.Material;
}

/** A socket in a frame of its own: x along the card, y up off the PCB (lying z, down), z out of its mouth (lying y). */
function socket(m: SocketMats): Group {
  const { w, h, d } = SOCKET,
    { housing } = m,
    s = new Group();
  const { holes, sleeves } = socketPins();
  const front = shapeOf(outlinePts({ x: -w / 2, y: -h / 2, w, h }, 0.6 * MM), holes);
  s.add(slab(front, -1.2 * MM, 0, housing, 0.3 * MM));
  const floor = { x: -w / 2 + 0.6 * MM, y: -h / 2 + 0.6 * MM, w: w - 1.2 * MM, h: h - 1.2 * MM };
  s.add(rectBox({ x: -w / 2, y: -h / 2, w, h }, -d, -1.2 * MM, housing), rectBox(floor, -1.3 * MM, -1.1 * MM, m.dark));
  s.add(instanced(new BoxGeometry(1, 1, 1), m.tin, sleeves));
  // the latch ridge on the outer face (away from the PCB) by the mouth
  s.add(rectBox({ x: -2.6 * MM, y: h / 2, w: 5.2 * MM, h: 1.6 * MM }, -4.5 * MM, -0.4 * MM, housing));
  return s;
}

/**
 * The 8-pin power sockets on the top edge, on the cooler's side of the PCB (its underside at `at.Zp`), their mouths toward the glass (standing):
 * keyed 2 x 4 Mini-Fit housings, the latch ridge on the outer side. Returns each mouth's middle standing (layout x and y, and the depth of the top
 * edge where a plug goes in).
 */
export function gpuSockets(
  g: Group,
  card: { visual: string; f: CardFrame },
  at: { Zp: number; hinge: number; stand: number; pcbT: number },
): { x: number; y: number; z: number }[] {
  const m: SocketMats = {
    housing: mat(0x13_15_18, { roughness: 0.5 }),
    dark: mat(0x05_06_08, { roughness: 0.9 }),
    tin: mat(0x95_9a_a3, { metalness: 0.8, roughness: 0.4 }),
  };
  const { f } = card,
    { h } = SOCKET,
    mouth = f.end + 6;
  return socketsAt(card.visual, f).map((sx) => {
    const s = socket(m);
    s.rotation.x = Math.PI / 2;
    s.position.set(sx, -mouth, at.Zp - h / 2);
    g.add(s);
    // its solder tails through the PCB's top edge, behind the housing
    return { x: sx, y: f.y0 + at.pcbT + h / 2, z: at.hinge + at.stand + 6 };
  });
}

/** A port's keyed outline across the bracket from `a` to `b`, from `c0` (away from the PCB: lying z0) to `c1`, its corners cut by `k`. */
function keyed(
  kind: Output['kind'],
  box: { a: number; b: number; c0: number; c1: number },
  k: number,
): threeTypes.Vector2[] {
  const { a, b, c0, c1 } = box;
  // (the cut corners are on the low side: HDMI's two, DP's one)
  const low =
    kind === 'hdmi' ? [wallPt(a + k, c0), wallPt(b - k, c0), wallPt(b, c0 + k)] : [wallPt(a + k, c0), wallPt(b, c0)];
  return [...low, wallPt(b, c1), wallPt(a, c1), wallPt(a, c0 + k)];
}

/** The materials of an output: the tinned shell, the dark mouth, the tongue and its gold contacts. */
interface OutputMats {
  shell: threeTypes.Material;
  dark: threeTypes.Material;
  tongue: threeTypes.Material;
  gold: threeTypes.Material;
}

/** One output on the PCB by the bracket. */
function output(g: Group, o: Output, at: { y0: number; Zp: number; m: OutputMats }): void {
  const { m } = at,
    xm = NIC_BRACKET_X + OUT_IN,
    yc = at.y0 + o.c,
    zc = at.Zp - outDepth(o),
    y0 = yc - o.w / 2,
    y1 = yc + o.w / 2,
    z0 = zc - o.h / 2,
    z1 = zc + o.h / 2,
    k = (o.kind === 'hdmi' ? 1.6 : 1.9) * MM,
    e = 0.45 * MM;
  const outline = keyed(o.kind, { a: y0, b: y1, c0: z0, c1: z1 }, k),
    mouth = keyed(o.kind, { a: y0 + e, b: y1 - e, c0: z0 + e, c1: z1 - e }, k - e * 0.4);
  g.add(prismX({ x0: xm, x1: xm + o.d, bevel: 0.2 * MM }, { outline, holes: [mouth] }, m.shell));
  // the floor of the mouth and the tongue, its contacts on the side toward the PCB
  g.add(rectBox({ x: xm + 8 * MM, y: y0 + e, w: MM, h: o.w - 2 * e }, z0 + e, z1 - e, m.dark));
  const tw = o.w * 0.66,
    tz = zc + o.h * 0.08;
  g.add(rectBox({ x: xm + 1.4 * MM, y: yc - tw / 2, w: 7 * MM, h: tw }, tz - 0.75 * MM, tz + 0.75 * MM, m.tongue));
  const contacts = { x: xm + 1.6 * MM, y: yc - tw / 2 + 0.5 * MM, w: 4 * MM, h: tw - MM };
  g.add(rectBox(contacts, tz + 0.75 * MM, tz + 0.85 * MM, m.gold));
}

/**
 * The display outputs on the PCB by the bracket (`OUTPUTS`): each a tinned steel shell keyed as a real one is (HDMI's two corners cut on the side
 * away from the PCB, DP's one), its mouth dark inside with the contact tongue in it.
 */
export function gpuOutputs(g: Group, f: CardFrame, Zp: number): void {
  const m: OutputMats = {
    shell: mat(0xb9_ba_bf, { metalness: 0.85, roughness: 0.33 }),
    dark: mat(0x05_06_08, { roughness: 0.85 }),
    tongue: mat(0x13_15_18, { roughness: 0.5 }),
    gold: mat(0xd4_af_5f, { metalness: 0.9, roughness: 0.3 }),
  };
  for (const o of OUTPUTS) {
    output(g, o, { y0: f.y0, Zp, m });
  }
}

/** The bracket's openings for the outputs (`gpuBracket`), a hair larger than each shell. */
export const outputHoles = (y0: number, Zp: number): casekit3dTypes.Span[] =>
  OUTPUTS.map((o) => {
    const yc = y0 + o.c,
      zc = Zp - outDepth(o),
      e = 0.5 * MM;
    return { y0: yc - o.w / 2 - e, y1: yc + o.w / 2 + e, z0: zc - o.h / 2 - e, z1: zc + o.h / 2 + e, r: 0.8 * MM };
  });
