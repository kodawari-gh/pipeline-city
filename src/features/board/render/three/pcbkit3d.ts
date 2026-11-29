// Small real parts for the PCBs of the sticks, the cards and the modules (docs/PC_PARTS.md "Detail"): passives with their tinned ends, moulded
// packages with their laser marking and pin-1 dimple, crystals and inductors. Sizes are real (23 layout units a mm); a part stands on a PCB
// top at depth z, its rect in layout coordinates (y down). The mask is in pcbmask3d.ts, the slab, labels and fingers in pcbshape3d.ts.
import { BoxGeometry } from 'three';
import type * as threeTypes from 'three';
import { instanced, rectBox, softBox } from '@/core/render/three/geometry';
import type * as geometryTypes from '@/core/render/three/geometry';
import { CERAMIC, NYLON, mat } from '@/core/render/three/materials';
import { decal, tex } from './casekit3d';
import { decalMat } from './pcbmask3d';

/** Layout units a millimetre (the case's scale). */
export const MM = 23;

/** A footprint with a side under this (3 mm) is a small part: a plain box, its rounded edge too small to read. */
const SMALL = 3 * MM;
/** A part's body: a plain box for a small footprint, else a box with rounded edges (`radius`). */
const body = (
  r: geometryTypes.RectLike,
  at: { z0: number; z1: number; radius: number },
  m: threeTypes.Material,
): threeTypes.Mesh =>
  Math.min(r.w, r.h) < SMALL ? rectBox(r, at.z0, at.z1, m) : softBox(r, at.z0, at.z1, m, at.radius);
/**
 * A part's material, named by its look. Each call makes its own: a part's fade and its disposal write to its materials, and a scene must not
 * share one with another scene (`buildmode3d.shared.test.ts`). The machine's material share (`shareMaterials`) folds the equal ones in a tree.
 */
const once = <T extends threeTypes.Material>(_key: string, make: () => T): T => make();

// ------------------------------------------------------------------ passives
/** A chip passive's body by package (mm: length, width, height). */
const PASSIVE = {
  '0201': [0.6, 0.3, 0.3],
  '0402': [1, 0.5, 0.5],
  '0603': [1.6, 0.8, 0.8],
  '0805': [2, 1.25, 1],
  '1206': [3.2, 1.6, 1.2],
} as const;
type PassivePkg = keyof typeof PASSIVE;
/** One passive: its centre, its package, a capacitor (tan ceramic) or a resistor (black top), turned to run along y. */
export interface Passive {
  x: number;
  y: number;
  pkg: PassivePkg;
  kind: 'cap' | 'res';
  turn?: boolean;
}

const capM = () => once('cap', () => mat(CERAMIC, { roughness: 0.55 }));
const resM = () => once('res', () => mat(0x13_15_18, { roughness: 0.5 }));
const tinM = () => once('tin', () => mat(0xb9_ba_bf, { metalness: 0.9, roughness: 0.32 }));

interface Box {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
}

/** A passive's boxes on a PCB top at depth z: its body and its two tinned ends. */
function passiveBoxes(p: Passive, z: number): { body: Box; ends: Box[] } {
  const [lMm, wMm, hMm] = PASSIVE[p.pkg],
    l = lMm * MM,
    w = wMm * MM,
    h = hMm * MM,
    e = l * 0.24,
    turned = p.turn === true;
  const shell: Box = turned
    ? { x: p.x, y: -p.y, z: z + h / 2, sx: w, sy: l - 2 * e, sz: h }
    : { x: p.x, y: -p.y, z: z + h / 2, sx: l - 2 * e, sy: w, sz: h };
  const ends = [-1, 1].map((s) =>
    turned
      ? { x: p.x, y: -(p.y + (s * (l - e)) / 2), z: z + h / 2, sx: w * 1.02, sy: e, sz: h * 1.04 }
      : { x: p.x + (s * (l - e)) / 2, y: -p.y, z: z + h / 2, sx: e, sy: w * 1.02, sz: h * 1.04 },
  );
  return { body: shell, ends };
}

/** Passives on a PCB top at depth z: each body between its two tinned ends (a resistor's top black, a capacitor tan all over). */
export function passives(g: threeTypes.Group, items: readonly Passive[], z: number): void {
  const caps: Box[] = [],
    ress: Box[] = [],
    ends: Box[] = [];
  for (const p of items) {
    const boxes = passiveBoxes(p, z);
    (p.kind === 'cap' ? caps : ress).push(boxes.body);
    ends.push(...boxes.ends);
  }
  const box = new BoxGeometry(1, 1, 1);
  if (caps.length > 0) {
    g.add(instanced(box, capM(), caps));
  }
  if (ress.length > 0) {
    g.add(instanced(box, resM(), ress));
  }
  if (ends.length > 0) {
    g.add(instanced(box, tinM(), ends));
  }
}

/** A row of `n` passives from (x, y), `step` apart along x (or y with `alongY`): a decoupling row along a package's edge. */
export interface PassiveRow {
  x: number;
  y: number;
  n: number;
  step: number;
  pkg: PassivePkg;
  kind?: 'cap' | 'res';
  turn?: boolean;
  alongY?: boolean;
}

export function passiveRow(row: PassiveRow): Passive[] {
  const { x, y, n, step, pkg: size, kind = 'cap', turn = false, alongY = false } = row;
  return Array.from({ length: n }, (_, k) => ({
    x: alongY ? x : x + k * step,
    y: alongY ? y + k * step : y,
    pkg: size,
    kind: k % 4 === 3 && kind === 'cap' ? 'res' : kind,
    turn,
  }));
}

// ------------------------------------------------------------------ packages
/** A package's corner, as its marking reads upright. */
type Corner = 'nw' | 'ne' | 'sw' | 'se';
const CORNER: Record<Corner, [number, number]> = {
  nw: [0.12, 0.12],
  ne: [0.88, 0.12],
  sw: [0.12, 0.88],
  se: [0.88, 0.88],
};

/** A marking: the package's size in mm, its mould and ink, the pin-1 dimple in corner `pin1`; `flip`: turned half round. */
interface Mark {
  wMm: number;
  hMm: number;
  mould: string;
  ink: string;
  dot: boolean;
  pin1?: Corner | undefined;
  flip?: boolean | undefined;
}

function paintPin1(c: CanvasRenderingContext2D, { w, h }: { w: number; h: number }, pin1: Corner): void {
  const [u, v] = CORNER[pin1];
  c.fillStyle = 'rgba(0,0,0,0.35)';
  c.beginPath();
  c.arc(w * u, h * v, Math.min(w, h) * 0.05, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.08)';
  c.lineWidth = 2;
  c.stroke();
}

/**
 * A package's top: its mould with the laser marking (lighter grey, as an etch reads), the pin-1 dimple in corner `pin1` (as the marking reads
 * upright). `flip`: the package lies turned half round, its marking upside down.
 */
function markTex(lines: readonly string[], mark: Mark): threeTypes.Texture | null {
  const { mould, ink, dot, pin1 = 'nw', flip = false } = mark;
  const px = 40,
    W = Math.max(64, Math.round(mark.wMm * px)),
    H = Math.max(64, Math.round(mark.hMm * px));
  return tex(`mark:${lines.join('|')}:${W}x${H}:${mould}:${ink}:${dot}:${pin1}:${flip}`, W, H, (c, w, h) => {
    c.fillStyle = mould;
    c.fillRect(0, 0, w, h);
    // the mould's fine stipple
    for (let i = 0; i < (w * h) / 60; i++) {
      c.fillStyle = `rgba(255,255,255,${0.012 + ((i * 7919) % 13) / 900})`;
      c.fillRect((i * 7907) % w, (i * 104_729) % h, 1, 1);
    }
    if (flip) {
      c.translate(w, h);
      c.rotate(Math.PI);
    }
    if (dot) {
      paintPin1(c, { w, h }, pin1);
    }
    const n = lines.length,
      longest = Math.max(4, ...lines.map((l) => l.length * 0.62)),
      fs = Math.min((h * 0.6) / Math.max(1, n), (w * 0.82) / longest);
    c.fillStyle = ink;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `600 ${fs}px "Consolas", "DejaVu Sans Mono", monospace`;
    for (const [i, l] of lines.entries()) {
      c.fillText(l, w / 2, h / 2 + (i - (n - 1) / 2) * fs * 1.3);
    }
  });
}

/** A package's look: its mould (black epoxy) or a nickel lid, its pin-1 dimple and the corner it is in, turned half round (`markTex`). */
export interface PkgLook {
  mould?: number;
  lid?: boolean;
  dot?: boolean;
  bevel?: number;
  pin1?: Corner;
  flip?: boolean;
  lidOnly?: boolean;
}
/** The height of a lidded package's substrate (`pkg` with `lid`): a controller's die stands on it, under the lid. */
export const lidBase = (h: number): number => Math.min(h * 0.35, 18);

/** A package on a PCB top at depth z, `h` tall, its marking `lines`, and its look. */
export interface Pkg extends PkgLook {
  z: number;
  h: number;
  lines: readonly string[];
}

function liddedPkg(g: threeTypes.Group, r: geometryTypes.RectLike, o: Pkg): threeTypes.MeshStandardMaterial {
  const { z, h, lines } = o,
    t = lidBase(h);
  if (o.lidOnly !== true) {
    g.add(body(r, { z0: z, z1: z + t, radius: 2 }, mat(0x17_3d_29, { roughness: 0.55 })));
  }
  const lid = { x: r.x + r.w * 0.06, y: r.y + r.h * 0.06, w: r.w * 0.88, h: r.h * 0.88 },
    m = mat(0x95_9a_a3, { metalness: 0.8, roughness: 0.4 });
  g.add(body(lid, { z0: z + t, z1: z + h, radius: 6 }, m));
  if (lines.length > 0) {
    const mark = { wMm: (r.w / MM) * 0.88, hMm: (r.h / MM) * 0.88, mould: '#9ca2aa', ink: '#5a5f68', dot: false };
    const face = markTex(lines, mark);
    g.add(decal(lid, z + h + 0.4, decalMat(face, { metal: 0.75, rough: 0.42 })));
  }
  return m;
}

/**
 * A moulded package (a BGA's or a QFN's body), its marking on top. With `lid`, a nickel-plated lid over a substrate (a controller's flip-chip
 * package): the green-brown substrate's edge shows under it. With `lidOnly` too, the lid alone: the caller builds the substrate (and the die
 * on it), so the lid can fade away over them (`lidBase` is the substrate's height).
 */
export function pkg(g: threeTypes.Group, r: geometryTypes.RectLike, o: Pkg): threeTypes.MeshStandardMaterial {
  if (o.lid === true) {
    return liddedPkg(g, r, o);
  }
  const { z, h, lines } = o,
    mould = o.mould ?? 0x17_19_1d,
    hexs = `#${mould.toString(16).padStart(6, '0')}`,
    m = once(`mould:${mould}`, () => mat(mould, { roughness: 0.58, metalness: 0.08 }));
  g.add(body(r, { z0: z, z1: z + h, radius: o.bevel ?? Math.min(6, h * 0.3) }, m));
  if (lines.length > 0) {
    const mark = {
      wMm: r.w / MM,
      hMm: r.h / MM,
      mould: hexs,
      ink: '#7b8089',
      dot: o.dot !== false,
      pin1: o.pin1,
      flip: o.flip,
    };
    const inset = { x: r.x + 1, y: r.y + 1, w: r.w - 2, h: r.h - 2 };
    const face = markTex(lines, mark);
    g.add(decal(inset, z + h + 0.4, decalMat(face, { rough: 0.6, metal: 0.05 })));
  }
  return m;
}

/** Where a small part stands: the PCB top's depth z, its height h, the value printed on it. */
export interface Stand {
  z: number;
  h: number;
  value?: string | undefined;
}

/** A crystal in its seam-sealed metal can (the controller's clock): a nickel lid on a ceramic base, its frequency stamped on it. */
export function crystal(g: threeTypes.Group, r: geometryTypes.RectLike, { z, h, value = '40.000' }: Stand): void {
  g.add(body(r, { z0: z, z1: z + h * 0.35, radius: 2 }, mat(NYLON, { roughness: 0.7 })));
  const lid = { x: r.x + r.w * 0.06, y: r.y + r.h * 0.08, w: r.w * 0.88, h: r.h * 0.84 };
  const can = mat(0xb9_ba_bf, { metalness: 0.9, roughness: 0.28 });
  g.add(body(lid, { z0: z + h * 0.35, z1: z + h, radius: 3 }, can));
  const mark = { wMm: lid.w / MM, hMm: lid.h / MM, mould: '#c9ced6', ink: '#6a6f78', dot: false };
  const face = markTex([value], mark);
  g.add(decal(lid, z + h + 0.3, decalMat(face, { metal: 0.85, rough: 0.3 })));
}

/** A shielded power inductor (a grey ferrite block with its value printed), as next to a regulator. */
export function inductor(g: threeTypes.Group, r: geometryTypes.RectLike, { z, h, value = 'R47' }: Stand): void {
  const m = once('ind', () => mat(0x4e_53_60, { roughness: 0.62, metalness: 0.15 }));
  g.add(body(r, { z0: z, z1: z + h, radius: Math.min(5, h * 0.25) }, m));
  const mark = { wMm: r.w / MM, hMm: r.h / MM, mould: '#5b6068', ink: '#2a2d33', dot: false };
  const top = { x: r.x + 2, y: r.y + 2, w: r.w - 4, h: r.h - 4 };
  const face = markTex([value], mark);
  g.add(decal(top, z + h + 0.4, decalMat(face, { rough: 0.62 })));
}
