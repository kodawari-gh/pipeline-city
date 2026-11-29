// Where every part of the router's board lies (routerboard3d.ts), tier by tier, in the board's own plate frame (x east, y DOWN from its top
// edge). Pure.
import type * as geometryTypes from '@/core/render/three/geometry';
import { MM } from './pcbkit3d';
import { RJ, ROUTER_FLOOR, ROUTER_SIZE, routerJack } from './router3d';

export const mm = (v: number): number => v * MM;

/** The PCB's thickness (1.6 mm), and how high its standoffs lift it off the plinth (4 mm). */
export const THICK = mm(1.6),
  STAND = mm(4);
/** Where the board lies in the router's frame: the height of its component side over the shelf (the plinth's top, the standoffs, the PCB) and the depth of its jack side (just behind the jacks' backs, which end `RJ.deep` behind their faces). */
export const BED = { y: ROUTER_FLOOR + STAND + THICK, z: routerJack(0)[2] - RJ.deep - 3 } as const;
/** The board's margin to the shell's ends, the room behind it to the shell's back wall, and the width of the jacks' strip on its front edge: its parts stand behind that. */
export const SIDE = 100;
const REAR = 140,
  STRIP = 293 + 20;

/** A footprint in mm: its corner (x east, y down from the board's top edge) and its size. */
type Box = readonly [x: number, y: number, w: number, h: number];
const rect = (b: Box): geometryTypes.RectLike => ({ x: mm(b[0]), y: mm(b[1]), w: mm(b[2]), h: mm(b[3]) });

/** How a tier's board is laid out: the SoC's package side and its die's (mm), the DRAM, the flash, the power. Positions are the part's corner in mm from the board's top-west corner. */
export interface Spec {
  soc: number;
  die: number;
  dram: Box[];
  flash: Box;
  tsop: boolean;
  power: Box;
  coils: Box[];
  reg: Box;
  xtal: Box;
  radio: Box | null;
  label: Box;
  wan: number;
  lan: number;
  socAt: Box;
}
/** The home router's, and the one of a tier with no layout of its own. */
const HOME: Spec = {
  soc: 13,
  die: 11,
  socAt: [47.8, 3, 13, 13],
  dram: [[33, 3.5, 8, 11]],
  flash: [25, 11.5, 5.3, 5.3],
  tsop: false,
  power: [2.2, 1.3, 9, 14],
  coils: [[13.5, 7.5, 4, 4]],
  reg: [19, 8, 3, 3],
  xtal: [63.5, 12.5, 3.2, 2.5],
  radio: [67.5, 2.5, 12, 12],
  label: [84, 1.7, 21.7, 6.5],
  wan: 4,
  lan: 5,
};
const SPEC: Readonly<Record<number, Spec>> = {
  1: HOME,
  2: {
    soc: 15,
    die: 12.8,
    socAt: [53.5, 3, 15, 15],
    dram: [
      [32, 2.5, 8, 11],
      [32, 14.5, 8, 11],
    ],
    flash: [25, 12, 5.3, 5.3],
    tsop: false,
    power: [2.2, 1.3, 9, 14],
    coils: [[13.5, 8, 4, 4]],
    reg: [19, 8.5, 3, 3],
    xtal: [71.5, 14, 3.2, 2.5],
    radio: [76, 2.5, 14, 14],
    label: [94, 1.7, 21.7, 6.5],
    wan: 5,
    lan: 7,
  },
  3: {
    soc: 19,
    die: 16.2,
    socAt: [64.5, 3, 19, 19],
    dram: [
      [46, 3, 10, 13],
      [46, 18, 10, 13],
    ],
    flash: [29, 4, 12, 20],
    tsop: true,
    power: [2.2, 1.3, 11, 16],
    coils: [
      [16, 4, 5, 5],
      [16, 11, 5, 5],
    ],
    reg: [22, 8, 5, 5],
    xtal: [87, 18, 3.2, 2.5],
    radio: null,
    label: [108, 2, 21.7, 6.5],
    wan: 8,
    lan: 12,
  },
  4: {
    soc: 23,
    die: 19.5,
    socAt: [88.5, 3, 23, 23],
    dram: [
      [60, 3, 10, 13],
      [72, 3, 10, 13],
      [60, 18, 10, 13],
      [72, 18, 10, 13],
    ],
    flash: [44, 4, 12, 20],
    tsop: true,
    power: [2.2, 2, 28, 20],
    coils: [[36, 12, 6, 6]],
    reg: [36, 5, 5, 5],
    xtal: [115, 22, 3.2, 2.5],
    radio: null,
    label: [133, 2, 21.7, 6.5],
    wan: 10,
    lan: 15,
  },
};

/** The tier a board is built for (the home router's for one with no layout) and its layout. */
export function specOf(tier: number): { t: number; spec: Spec } {
  const spec = SPEC[tier];
  return spec ? { t: tier, spec } : { t: 1, spec: HOME };
}

/** The board of a tier laid out for a body `depth` deep: every part's rectangle in the plate frame (units), and the board's own. Pure. */
export interface BoardFit {
  board: geometryTypes.RectLike;
  soc: geometryTypes.RectLike;
  die: geometryTypes.RectLike;
  dram: geometryTypes.RectLike[];
  flash: geometryTypes.RectLike;
  power: geometryTypes.RectLike;
  psu: geometryTypes.RectLike | null;
  coils: geometryTypes.RectLike[];
  reg: geometryTypes.RectLike;
  xtal: geometryTypes.RectLike;
  radio: geometryTypes.RectLike | null;
  ufl: geometryTypes.RectLike[];
  wanphy: geometryTypes.RectLike;
  lanphy: geometryTypes.RectLike;
  label: geometryTypes.RectLike;
  /** Where the jacks' strip begins (a y from the top edge): nothing but the two PHYs stands under it. */
  strip: number;
}

/** The radio module's two aerial sockets, east of it. */
const aerials = (radio: geometryTypes.RectLike): geometryTypes.RectLike[] =>
  [0, 1].map((k) => ({
    x: radio.x + radio.w + mm(1.5),
    y: radio.y + mm(0.5) + k * mm(6),
    w: mm(2.5),
    h: mm(2.5),
  }));

export function routerBoardFit(tier: number, depth: number): BoardFit {
  const { t, spec: S } = specOf(tier),
    W = (ROUTER_SIZE[t]?.w ?? 0) - 2 * SIDE,
    H = Math.max(mm(30), depth + BED.z - REAR);
  const strip = H - STRIP,
    soc = rect(S.socAt),
    at = (cx: number, side: number): geometryTypes.RectLike => ({
      x: cx - mm(side) / 2,
      y: strip - 10 - mm(side),
      w: mm(side),
      h: mm(side),
    });
  // (a jack's middle in the plate: the jacks stand 420 + 440 k from the east end)
  const jackX = (k: number): number => W - (-routerJack(k)[0] - SIDE);
  const c = { x: soc.x + soc.w / 2, y: soc.y + soc.h / 2 },
    side = mm(S.die);
  const radio = S.radio ? rect(S.radio) : null;
  return {
    board: { x: 0, y: 0, w: W, h: H },
    soc,
    die: { x: c.x - side / 2, y: c.y - side / 2, w: side, h: side },
    dram: S.dram.map((b) => rect(b)),
    flash: rect(S.flash),
    power: rect(S.power),
    psu: t === 4 ? { x: mm(2.2), y: mm(25), w: mm(28), h: mm(20) } : null,
    coils: S.coils.map((b) => rect(b)),
    reg: rect(S.reg),
    xtal: rect(S.xtal),
    radio,
    ufl: radio ? aerials(radio) : [],
    wanphy: at(jackX(4), S.wan),
    lanphy: at((jackX(0) + jackX(1)) / 2, S.lan),
    label: rect(S.label),
    strip,
  };
}

/** The smallest rectangle that holds all of `rs`. */
export function hull(rs: readonly geometryTypes.RectLike[]): geometryTypes.RectLike {
  const x0 = Math.min(...rs.map((r) => r.x)),
    y0 = Math.min(...rs.map((r) => r.y)),
    x1 = Math.max(...rs.map((r) => r.x + r.w)),
    y1 = Math.max(...rs.map((r) => r.y + r.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
