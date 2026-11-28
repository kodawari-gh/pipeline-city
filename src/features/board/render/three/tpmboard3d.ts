// The TPM daughterboard's PCB and what stands on it (`tpm3d.ts` puts them together): its two looks, its outline, the female connector under it,
// the chip's legs, the status LED, the solder joints and the mask over the routed copper of both faces.
import { BoxGeometry, LatheGeometry, Matrix4, Shape, Vector2 } from 'three';
import type * as threeTypes from 'three';
import { extrude, instanced, rectBox, SEG, softBox } from '@/core/render/three/geometry';
import type * as geometryTypes from '@/core/render/three/geometry';
import { NYLON, mat } from '@/core/render/three/materials';
import { must } from '@/core/render/must';
import { CU } from '@/features/tpm/render/tpmcopper';
import type * as tpmcopperTypes from '@/features/tpm/render/tpmcopper';
import { MM } from './pcbkit3d';
import type * as pcbcopper3dTypes from './pcbcopper3d';
import { maskTop } from './pcbmask3d';
import type * as pcbmask3dTypes from './pcbmask3d';
import { arc } from './pcbshape3d';

type RectLike = geometryTypes.RectLike;
type Pins = readonly (readonly [number, number])[];

const tin = (): threeTypes.MeshStandardMaterial => mat(0xb9_ba_bf, { metalness: 0.9, roughness: 0.3 });
const solder = (): threeTypes.MeshStandardMaterial => mat(0xb9_ba_bf, { metalness: 0.92, roughness: 0.22 });

/**
 * A board's look by module: its mask, the copper under it, its pads' finish, the chip's marking, the generation on its silkscreen and its
 * revision. Both share the routing: the two chips have the same LPC pinout.
 */
export const LOOK = {
  'tpm-1': {
    mask: 0x16_3e_2b,
    art: { mask: '#163e2b', trace: '#1f5139', pad: '#b3b7bb' },
    mark: ['PL 9635 TT 1.2', 'FW 3.19  B2', 'TWN 2644'],
    gen: '1.2',
    rev: 'A',
  },
  'tpm-2': {
    mask: 0x12_15_19,
    art: { mask: '#121519', trace: '#1b2027', pad: '#c9a85e' },
    mark: ['PL 9665 TT 2.0', 'FW 5.63  A3', 'TWN 2645'],
    gen: '2.0',
    rev: 'B',
  },
} as const;

type TpmLook = (typeof LOOK)[keyof typeof LOOK];

/** The corners' radius of the board. */
const CORNER_R = 12;

/** The board's outline over `p`: an 18 x 13 mm rectangle, its corners rounded. */
export function boardOutline(p: RectLike): [number, number][] {
  const rc = CORNER_R,
    X0 = p.x,
    Y0 = p.y,
    X1 = p.x + p.w,
    Y1 = p.y + p.h;
  return [
    ...arc({ x: X0 + rc, y: Y0 + rc, r: rc }, [Math.PI, Math.PI * 1.5], 4),
    ...arc({ x: X1 - rc, y: Y0 + rc, r: rc }, [-Math.PI / 2, 0], 4),
    ...arc({ x: X1 - rc, y: Y1 - rc, r: rc }, [0, Math.PI / 2], 4),
    ...arc({ x: X0 + rc, y: Y1 - rc, r: rc }, [Math.PI / 2, Math.PI], 4),
  ];
}

/**
 * The female connector under the board, from its mating face at depth `mate` up to `top`: 2 x 7 cells on the header's pitch, the keyed cell
 * plugged; its contacts' tails come up through the board's contacts (`tpmCopper`).
 */
export function connector(
  g: threeTypes.Group,
  header: { cols: number; rows: number; r: RectLike; pins: Pins },
  depth: { mate: number; top: number },
): void {
  const { cols, rows, r, pins } = header,
    { mate } = depth;
  const house = { x: r.x + 10, y: r.y + 10, w: cols * 52, h: rows * 52 },
    pbt = mat(0x1d_1e_22, { roughness: 0.52 });
  g.add(softBox(house, mate, depth.top, pbt, 5));
  const box = new BoxGeometry(1, 1, 1),
    dark = mat(0x05_06_08, { roughness: 0.9 });
  // its mating face: a chamfered entry to each contact; the V notches between the cells along both long sides
  const entries = pins.map(([x, y]) => ({ x, y: -y, z: mate - 0.4, sx: 22, sy: 22, sz: 1 }));
  g.add(instanced(box, dark, entries));
  const notches = Array.from({ length: (cols - 1) * 2 }, (_, k) => {
    const x = house.x + 52 * (1 + (k % (cols - 1))),
      y = k < cols - 1 ? house.y : house.y + house.h;
    return { x, y: -y, z: mate + 14, sx: 4, sy: 3, sz: 28 };
  });
  g.add(instanced(box, dark, notches));
}

/**
 * A gull-wing leg (a TSSOP's), standing on a PCB top at depth 0: out of the body's side at half its height, bent down to its foot on the pad. Its
 * profile runs out along +y (world: north), its 0.22 mm width along x.
 */
function gullWing(): threeTypes.BufferGeometry {
  const s = new Shape(),
    t = 3.5;
  s.moveTo(-3, 13 + t / 2);
  s.lineTo(4.7, 13 + t / 2);
  s.lineTo(10.7, t);
  s.lineTo(20, t);
  s.lineTo(20, 0);
  s.lineTo(9.3, 0);
  s.lineTo(3.3, 13 - t / 2);
  s.lineTo(-3, 13 - t / 2);
  s.closePath();
  const w = 0.22 * MM;
  return extrude(s, { depth: w, bevelEnabled: false }).applyMatrix4(
    new Matrix4().set(0, 0, 1, -w / 2, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1),
  );
}

/** The chip's legs on their pads (`pads`), along both long sides of its `body`, on a PCB top at depth z. */
export function chipLegs(
  g: threeTypes.Group,
  chip: { body: RectLike; pads: readonly { c: readonly [number, number] }[] },
  z: number,
): void {
  const { body, pads } = chip;
  const legs = instanced(
    gullWing(),
    tin(),
    pads.map((q) =>
      q.c[1] < body.y ? { x: q.c[0], y: -body.y, z } : { x: q.c[0], y: -(body.y + body.h), z, rz: Math.PI },
    ),
  );
  legs.name = 'tpm-legs';
  g.add(legs);
}

/** A 0603 LED turned along y, centred at `at` on a PCB top at depth z: its white base, its dark lens (unlit), the tinned ends. */
export function led(g: threeTypes.Group, { x, y }: { x: number; y: number }, z: number): void {
  const L = 1.6 * MM,
    W = 0.8 * MM,
    e = 0.3 * MM;
  const base = { x: x - W / 2, y: y - L / 2 + e, w: W, h: L - 2 * e };
  g.add(rectBox(base, z, z + 6, mat(NYLON, { roughness: 0.6 })));
  for (const s of [-1, 1]) {
    g.add(rectBox({ x: x - W / 2, y: s < 0 ? y - L / 2 : y + L / 2 - e, w: W, h: e }, z, z + 8, tin()));
  }
  const lens = { x: x - W / 2 + 1.5, y: y - L / 2 + e + 1, w: W - 3, h: L - 2 * e - 2 };
  g.add(softBox(lens, z + 6, z + 14, mat(0x13_15_18, { roughness: 0.16, metalness: 0 }), 2.5));
}

/**
 * A solder joint: the fillet from the pad up to the tail's rounded tip, lathed on `SEG.joint` sides. Its profile is sampled to `SEG.jointRings`
 * bands (the base and the tip kept), so the outer size stays the same.
 */
function solderFillet(): LatheGeometry {
  const P: [number, number][] = [
    [15, 0],
    [13, 1],
    [10.6, 2.6],
    [9, 4.6],
    [8, 7.2],
    [7.4, 10.5],
    [7.2, 15],
    [6.6, 18],
    [5, 20],
    [2.6, 21],
    [0, 21.3],
  ];
  const last = P.length - 1;
  const pts = Array.from({ length: SEG.jointRings + 1 }, (_, k) =>
    must(P[Math.round((k * last) / SEG.jointRings)], 'solder ring'),
  );
  return new LatheGeometry(
    pts.map(([r, z]) => new Vector2(r, z)),
    SEG.joint,
  ).rotateX(Math.PI / 2);
}

/** The contacts' tails, cut short in their solder: a concave fillet over the pad climbing the tail to its rounded tip, 0.9 mm over the board. */
export function solderTails(g: threeTypes.Group, pins: Pins, z: number): void {
  g.add(
    instanced(
      solderFillet(),
      solder(),
      pins.map(([x, y]) => ({ x, y: -y, z })),
    ),
  );
}

/** What the masks of a module are painted from: its look, its board's rect, its routed copper, the chip's body. */
export interface TpmMasks {
  visual: string;
  look: TpmLook;
  p: RectLike;
  cu: tpmcopperTypes.TpmCopper;
  body: RectLike;
}

/** One face's routed copper (`tpmCopper`) and its ground pour. */
function faceCopper(cu: tpmcopperTypes.TpmCopper, layer: tpmcopperTypes.Layer): pcbcopper3dTypes.MaskCopper {
  const top = layer === 'top',
    p1 = must(
      cu.pads.find((q) => q.id === 'U1.1'),
      'pad U1.1',
    );
  return {
    traces: cu.traces.filter((t) => t.layer === layer).map((t) => ({ pts: t.pts, w: t.w, gnd: t.net === 'GND' })),
    vias: cu.vias.map((v) => ({ x: v.x, y: v.y, gnd: v.net === 'GND' })),
    holes: cu.holes.map((q) => ({ x: q.x, y: q.y, square: q.pin === 1, gnd: q.net === 'GND' })),
    keep: top ? cu.pads.filter((q) => q.net !== 'GND').map((q) => q.r) : [],
    fiducials: top ? cu.fiducials.map(([x, y]) => ({ x, y, r: CU.fid })) : [],
    dots: top ? [{ x: p1.r.x + p1.r.w + 7, y: p1.r.y + 1, r: 3 }] : [],
    via: CU.via,
    drill: CU.drill,
    ring: CU.ring,
    hole: CU.hole,
    pour: { clear: CU.pour, edge: CU.edge, round: CORNER_R - CU.edge },
  };
}

/** The top face's picture: the copper, the pads, the silkscreen (the maker, the module and its bus, contact 1, the designators). */
function topArt({ look, p, cu, body }: TpmMasks): pcbmask3dTypes.MaskArt {
  const j1 = must(
      cu.holes.find((q) => q.pin === 1),
      'contact 1',
    ),
    Y1 = p.y + p.h;
  return {
    ...look.art,
    seed: 0,
    copper: faceCopper(cu, 'top'),
    pads: cu.pads.map((q) => q.r),
    text: [
      { x: p.x + 44, y: Y1 - 19, s: `SIGIL  TPM ${look.gen}  LPC`, mm: 0.72 },
      { x: p.x + 10, y: j1.y, s: '1', mm: 0.7 },
      { x: p.x + 40, y: body.y - 6, s: 'U1', mm: 0.7 },
      { x: p.x + 12, y: p.y + 128, s: 'C1', mm: 0.6 },
    ],
  };
}

/**
 * The mask over the routed copper (`tpmCopper`) and its ground pours, on both faces (`depth`: the underside's and the top's); the pads in the
 * board's finish; the silkscreen.
 */
export function tpmMasks(g: threeTypes.Group, m: TpmMasks, depth: { z0: number; z1: number }): void {
  const { visual, look, p, cu } = m;
  g.add(maskTop(`tpm-top:${visual}`, { r: p, z: depth.z1, px: 96 }, topArt(m)));
  g.add(
    maskTop(
      `tpm-under:${visual}`,
      { r: p, z: depth.z0, under: true, px: 48 },
      {
        ...look.art,
        seed: 0,
        copper: faceCopper(cu, 'bottom'),
        text: [{ x: p.x + 22, y: p.y + 24, s: `REV ${look.rev}  2645`, mm: 0.7 }],
      },
    ),
  );
}
