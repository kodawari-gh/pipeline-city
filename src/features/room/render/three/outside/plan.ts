// The city outside the room's window (drawn by `view.ts`), in metres: x east, y up from the street, z out of our facade, so the city lies at
// z < 0. The room is a flat on the fifteenth floor, its floor 45 m up: the room's camera, moved here (`toOutside`), looks over the street
// below and the roofs of the blocks across, down an avenue to the downtown towers. A grid of streets and avenues, blocks of buildings on
// lots, taller toward the downtown core. Pure: the sizes and the places.
import { FLOOR_Y, WALL_T } from '../roomplan';
import { GRID, PARKS, blockRect, downtown, rng } from './plangrid';
import type * as gridTypes from './plangrid';

/** Room units per metre: the room is built at real sizes. */
export const M = 18_700;
/** The room's floor above the street (m): the fifteenth floor. */
export const FLOOR_UP = 45;

/** A room point (world units) in the outside's metres. A direction or a turn is the same in both. */
export const toOutside = (x: number, y: number, z: number): [number, number, number] => [
  x / M,
  (y + FLOOR_Y) / M + FLOOR_UP,
  (z + WALL_T) / M,
];

export { CURB, GRID, PARKS, avenueX, blockRect, downtown, rng, streetZ } from './plangrid';
export type { Rect } from './plangrid';
export { CAR_COLOURS, DETAIL, LANES, heading, lamps, onCrossing, parked, trees } from './planstreet';
export type { Car, Lamp, Tree, TreeKind } from './planstreet';

/**
 * A building's facade: `glass` a curtain wall of tinted glass on slim mullions; `grid` an office's stone grid with deep windows; `tile` a
 * walk-up's tiled front (a few in brick) with punched windows; `band` ribbon windows between concrete bands, a flat block's balconies on its
 * street side. Each sets the bay's width and the storey's height.
 */
export type Style = 'glass' | 'grid' | 'tile' | 'band';
export const STYLES: Record<Style, { bay: number; storey: number; win: readonly [number, number]; refl: number }> = {
  glass: { bay: 1.5, storey: 3.9, win: [0.94, 0.84], refl: 0.85 },
  grid: { bay: 3, storey: 3.8, win: [0.62, 0.62], refl: 0.35 },
  tile: { bay: 3, storey: 3.2, win: [0.5, 0.55], refl: 0.15 },
  band: { bay: 6, storey: 3.2, win: [0.97, 0.5], refl: 0.45 },
};

/** One stage of a building: its footprint, from y0 up to y1. A tower is a podium, its shaft set back, a top set back again. */
export interface Tier extends gridTypes.Rect {
  y0: number;
  y1: number;
}

export interface Building {
  tiers: Tier[];
  style: Style;
  /** The walls' colour (the frame round the windows) and the glass's tint, sRGB hex. */
  frame: number;
  tint: number;
  /** A roof crown: a mast with a beacon, a spire, a lit crown, or none. */
  crown: 'none' | 'mast' | 'spire' | 'lantern';
  seed: number;
  /** A landmark's own light, sRGB hex: at night its head, its edges and its crown are lit in it, so the skyline reads after dark. */
  light?: number;
}

/** A building's highest tier. */
export const topTier = (b: Building): Tier => {
  const t = b.tiers.at(-1);
  if (!t) {
    throw new Error('a building has no tier');
  }
  return t;
};

/** The height of a building's top. */
export const topOf = (b: Building): number => topTier(b).y1;

const FRAMES: Record<Style, readonly number[]> = {
  glass: [0x2c_31_38, 0x3c_43_4b, 0x8e_96_9e, 0x1e_22_26, 0x23_28_2e],
  grid: [0xc9_c6_bf, 0xa9_a7_a2, 0xdc_da_d5, 0x7f_7f_7c, 0x5a_5d_60],
  tile: [0xc4_b9_a7, 0xa3_9a_8e, 0xdb_d5_ca, 0x7a_73_6c, 0x5f_5a_56, 0x9a_5a_40],
  band: [0xd9_d9_d4, 0xa8_aa_a8, 0xbd_ba_b3, 0x6a_6e_72, 0x4c_50_55],
};
const TINTS: Record<Style, readonly number[]> = {
  glass: [0x5f_7f_96, 0x4f_7c_7a, 0x6c_7a_8c, 0x3f_5a_78, 0x7d_8b_93, 0x2f_3c_48],
  grid: [0x3a_44_50, 0x4a_50_58, 0x34_40_4a],
  tile: [0x2a_2e_33, 0x33_37_3b],
  band: [0x41_56_6a, 0x3d_4a_50, 0x55_62_6e],
};

/** The tall landmarks, set by hand in the middles of their blocks (i, j): the footprint's half sizes, the height, the crown, the light. */
const LANDMARKS = [
  { i: -2, j: 35, hx: 26, hz: 26, h: 410, crown: 'spire', light: 0xff_e0_b4 },
  { i: 0, j: 30, hx: 30, hz: 22, h: 300, crown: 'lantern', light: 0xff_b0_62 },
  { i: -3, j: 39, hx: 24, hz: 26, h: 360, crown: 'mast', light: 0x6f_dc_ff },
  { i: 6, j: 41, hx: 28, hz: 26, h: 290, crown: 'mast', light: 0xff_7a_52 },
  { i: 1, j: 9, hx: 20, hz: 20, h: 105, crown: 'lantern' },
] as const;

/** A random entry of a list. */
const pick = <T>(r: () => number, xs: readonly T[]): T => {
  const x = xs[Math.floor(r() * xs.length)];
  if (x === undefined) {
    throw new RangeError('pick: no entry to draw');
  }
  return x;
};

/** The style of a tower, drawn at random. */
function towerStyle(r: () => number): Style {
  if (r() < 0.66) {
    return 'glass';
  }
  return r() < 0.55 ? 'grid' : 'band';
}

/** The style of a low building, drawn at random. */
function lowStyle(r: () => number): Style {
  if (r() < 0.32) {
    return 'tile';
  }
  if (r() < 0.45) {
    return 'band';
  }
  return r() < 0.5 ? 'grid' : 'glass';
}

/** Where a lot is: its middle, how downtown it is, how far out from the window (0 to 1). */
interface Site {
  cx: number;
  cz: number;
  d: number;
  out: number;
}

// the blocks nearest the window are old and low, so the window sees over them into the city
function siteOf(lot: gridTypes.Rect): Site {
  const cx = (lot.x0 + lot.x1) / 2,
    cz = (lot.z0 + lot.z1) / 2;
  return { cx, cz, d: downtown(cx, cz), out: Math.min(1, Math.hypot(cx - GRID.av0, cz) / 900) };
}

/** The height drawn for a building that is not set by hand (m), before it is rounded to storeys. */
function freeHeight({ cx, cz, d, out }: Site, r: () => number, tower: boolean): number {
  const h = tower ? 50 + r() * 60 * out + d * (60 + r() * 170) : 11 + r() * (14 + 22 * out) + d * 30;
  // out of the core a tower stays under the line from the window to the sky over the city, so the skyline is the downtown's
  return d < 0.3 ? Math.min(h, 38 + 0.075 * Math.hypot(cx - GRID.av0, cz)) : h;
}

/** The floor level nearest to height `y`. */
const atFloor = (y: number, storey: number): number => Math.round(y / storey) * storey;

/** A rectangle drawn in by `k` on every side. */
const shrunk = ({ x0, x1, z0, z1 }: gridTypes.Rect, k: number): gridTypes.Rect => ({
  x0: x0 + k,
  x1: x1 - k,
  z0: z0 + k,
  z1: z1 - k,
});

/** A tower's shaft and the three steps back above `top`, up to `h`. */
function stepped(shaft: Tier, { h, top, k, storey }: { h: number; top: number; k: number; storey: number }): Tier[] {
  const out = [shaft];
  let below = shaft;
  for (let n = 1; n <= 3; n++) {
    const y1 = n === 3 ? h : atFloor(top + ((h - top) * n) / 3, storey);
    if (y1 > below.y1) {
      below = { ...shrunk(below, k * 0.7), y0: below.y1, y1 };
      out.push(below);
    }
  }
  return out;
}

/**
 * A tall tower's tiers: a podium on the whole lot, the shaft set back from it (some a slab, thin one way), then its top: set back once,
 * stepped back in three, or straight up.
 */
function towerTiers(lot: gridTypes.Rect, r: () => number, { h, storey }: { h: number; storey: number }): Tier[] {
  const dd = lot.z1 - lot.z0,
    pod = storey * (2 + Math.floor(r() * 3)),
    inset = 3 + r() * 4,
    top = h * (0.72 + r() * 0.15),
    slab = r() < 0.3 && dd > 34 ? dd * 0.18 : 0,
    podium: Tier = { ...lot, y0: 0, y1: pod },
    shaft: Tier = {
      x0: lot.x0 + inset,
      x1: lot.x1 - inset,
      z0: lot.z0 + inset + slab,
      z1: lot.z1 - inset - slab,
      y0: pod,
      y1: atFloor(top, storey),
    },
    form = r(),
    k = 2 + r() * 3;
  if (form < 0.45) {
    return [podium, shaft, { ...shrunk(shaft, k), y0: shaft.y1, y1: h }];
  }
  if (form < 0.75 && Math.min(shaft.x1 - shaft.x0, shaft.z1 - shaft.z0) > 6 * k) {
    return [podium, ...stepped(shaft, { h, top, k, storey })];
  }
  return [podium, { ...shaft, y1: h }];
}

/** The crown drawn for a building of height `h`. */
function crownOf(h: number, r: () => number): Building['crown'] {
  if (h > 120 && r() < 0.45) {
    return 'mast';
  }
  return h > 150 && r() < 0.3 ? 'lantern' : 'none';
}

/** What a landmark sets by hand. */
interface Forced {
  h: number;
  crown: Building['crown'];
  light?: number | undefined;
}

/** One building on a lot, its height drawn from how downtown the lot is. */
function building(lot: gridTypes.Rect, r: () => number, forced?: Forced): Building {
  const site = siteOf(lot),
    tower = forced !== undefined || r() < 0.035 * site.out + 0.6 * site.d,
    drawn = forced?.h ?? freeHeight(site, r, tower),
    style = tower ? towerStyle(r) : lowStyle(r),
    { storey } = STYLES[style],
    h = Math.max(storey * 3, atFloor(drawn, storey)),
    tall = tower && h > 60 && Math.min(lot.x1 - lot.x0, lot.z1 - lot.z0) > 26,
    tiers = tall ? towerTiers(lot, r, { h, storey }) : [{ ...lot, y0: 0, y1: h }],
    crown = forced?.crown ?? crownOf(h, r);
  return {
    tiers,
    style,
    frame: pick(r, FRAMES[style]),
    tint: pick(r, TINTS[style]),
    crown,
    seed: Math.floor(r() * 1e6),
    ...(forced?.light === undefined ? {} : { light: forced.light }),
  };
}

const isPark = (i: number, j: number): boolean => PARKS.some(([a, b]) => a === i && b === j);

/** Every building of the city, block by block: each block cut into lots across and along, some lots joined for a tower. */
export function buildings(): Building[] {
  const r = rng(13),
    out: Building[] = [];
  for (let j = 0; j < GRID.rows; j++) {
    for (let i = -GRID.cols; i < GRID.cols; i++) {
      if (isPark(i, j)) {
        continue;
      }
      const b = blockRect(i, j),
        mid: [number, number] = [(b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2];
      // far out the city thins to the edge of the view
      if (Math.hypot(mid[0] * 0.8, mid[1]) > 4300) {
        continue;
      }
      const mark = LANDMARKS.find((l) => l.i === i && l.j === j);
      if (mark) {
        const [x, z] = mid;
        out.push(
          building({ x0: x - mark.hx, x1: x + mark.hx, z0: z - mark.hz, z1: z + mark.hz }, r, {
            h: mark.h,
            crown: mark.crown,
            ...('light' in mark ? { light: mark.light } : {}),
          }),
        );
        // its plaza round it, low wings at the block's ends
        for (const [x0, x1] of [
          [b.x0, b.x0 + 18],
          [b.x1 - 18, b.x1],
        ] as const) {
          out.push(building({ x0, x1, z0: b.z0, z1: b.z1 }, r, { h: 14 + r() * 10, crown: 'none' }));
        }
        continue;
      }
      out.push(...lots(b, r));
    }
  }
  return out;
}

/** A plain block's buildings. Lots: two or three rows along z, cut across x in widths of 14 to 40 m; a tower takes a deeper lot. */
function lots(b: gridTypes.Rect, r: () => number): Building[] {
  const out: Building[] = [],
    rows = r() < 0.5 ? 2 : 1,
    depth = (b.z1 - b.z0) / rows;
  for (let q = 0; q < rows; q++) {
    const z0 = b.z0 + q * depth,
      z1 = z0 + depth;
    for (let x = b.x0; x < b.x1 - 6;) {
      let w = 14 + r() * 26;
      if (b.x1 - (x + w) < 12) {
        w = b.x1 - x;
      }
      out.push(building({ x0: x, x1: x + w, z0, z1 }, r));
      x += w;
    }
  }
  return out;
}
