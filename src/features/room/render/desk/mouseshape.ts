import { mix } from '@/core/render/ink';

// The shape of the mouse on the desk, without its drawing (`peripherals.ts` draws it): a body made of cross-sections along its length (the plan from a
// top-down photo, the top line from a side drawing, the dome section from a back photo), lit tile by tile, on a dark skirt. The scroll wheel is in `mousewheel.ts`.

export type Pt = [number, number];
/** A point of a thing on the desk: across, toward the viewer, and up. */
export type Placer = (px: number, pz: number, h?: number) => Pt;
/** A polygon and its colour. */
export interface Tile {
  pts: Pt[];
  col: string;
}

/** The mouse (width, length, height of its crest: about 0.65 of the width, as in the owner's photos), turned `yaw` degrees. */
export const MOUSE = { w: 900, l: 1800, h: 575, yaw: -35 };

function item<T>(list: readonly T[], i: number): T {
  const v = list[i];
  if (v === undefined) {
    throw new Error(`mouse: no item ${i}`);
  }
  return v;
}

/** `n + 1` places from 0 to 1, closer together at the two ends, where the outline turns. */
const spaced = (n: number): number[] =>
  Array.from({ length: n + 1 }, (_, i) => 0.5 - 0.5 * Math.cos((i / n) * Math.PI));

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** How wide the mouse is at `u` along its length (0 at the buttons, 1 at the palm), as a part of its full width, read off a top-down photo of a gaming mouse: a nearly square front with rounded corners, a slight waist, the widest a little behind the middle, and a round rear. */
const widthAt = (u: number): number => {
  if (u < 0.08) {
    return 0.93 * (1 - (1 - u / 0.08) ** 2.4) ** (1 / 2.4);
  }
  if (u > 0.76) {
    return Math.sqrt(1 - ((u - 0.76) / 0.24) ** 2);
  }
  return 0.93 - 0.015 * Math.sin(Math.PI * smooth(0.2, 0.62, u)) + 0.07 * smooth(0.45, 0.76, u);
};

/** The outline of the mouse's footprint at a scale (z toward the viewer, the palm): the front (the buttons) at the top of a plan, rounded at the corners, the rear round. */
export const mouseOutline = (k: number, n = 40): Pt[] => {
  const us = spaced(n);
  const at = (u: number, side: number): Pt => [side * (MOUSE.w / 2) * widthAt(u) * k, (u - 0.5) * MOUSE.l * k];
  return [
    ...us.map((u) => at(u, 1)),
    ...us
      .toReversed()
      .slice(1, -1)
      .map((u) => at(u, -1)),
  ];
};

const cross = (o: Pt, u: Pt, v: Pt): number => (u[0] - o[0]) * (v[1] - o[1]) - (u[1] - o[1]) * (v[0] - o[0]);

/** One side of the convex hull of sorted points. */
function chain(sorted: readonly Pt[]): Pt[] {
  const side: Pt[] = [];
  for (const q of sorted) {
    while (side.length >= 2 && cross(item(side, side.length - 2), item(side, side.length - 1), q) <= 0) {
      side.pop();
    }
    side.push(q);
  }
  return side;
}

/** The convex hull of some points (a mouse's silhouette is the hull of its rings). */
export function hull(pts: readonly Pt[]): Pt[] {
  const a = pts.toSorted((u, v) => u[0] - v[0] || u[1] - v[1]);
  return [...chain(a).slice(0, -1), ...chain(a.toReversed()).slice(0, -1)];
}

/** The skirt's height as a part of the height there. */
const SK = 0.12;
/** The mouse's side line from the owner's drawing, as `[u, height as a part of the crest]` with `u` 0 at the buttons and 1 at the palm: low at the front, a steady climb, the crest about half way, then a long curve down that turns steeply at the rear. (The drawing's scroll-wheel bump is left out: it is a part of its own.) */
const SIDE: [number, number][] = [
  [0, 0.34],
  [0.144, 0.61],
  [0.294, 0.84],
  [0.387, 0.955],
  [0.486, 1],
  [0.585, 0.983],
  [0.694, 0.871],
  [0.784, 0.73],
  [0.874, 0.53],
  [0.955, 0.264],
  [1, 0.15],
];

const sideAt = (k: number): [number, number] => item(SIDE, Math.max(0, Math.min(SIDE.length - 1, k)));

/** The slope of the top line at the point `k` of `SIDE`: its neighbours', level at the crest. */
const slopeOf = (k: number): number => {
  if (sideAt(k)[0] === 0.486) {
    return 0;
  }
  const [ax, ay] = sideAt(k - 1),
    [bx, by] = sideAt(k + 1);
  return (by - ay) / (bx - ax);
};

/** The height of the mouse's top line at `u`: a smooth curve through `SIDE` (a cubic that follows the neighbours' slope at each point, level at the crest). */
const heightAt = (u: number): number => {
  let i = 0;
  while (i < SIDE.length - 2 && u > sideAt(i + 1)[0]) {
    i++;
  }
  const [x0, y0] = sideAt(i),
    [x1, y1] = sideAt(i + 1),
    d = x1 - x0,
    t = Math.min(1, Math.max(0, (u - x0) / d)),
    t2 = t * t,
    t3 = t2 * t;
  return (
    (2 * t3 - 3 * t2 + 1) * y0 +
    (t3 - 2 * t2 + t) * d * slopeOf(i) +
    (-2 * t3 + 3 * t2) * y1 +
    (t3 - t2) * d * slopeOf(i + 1)
  );
};

/** The section across the width (k of the half width at a station, f of the height there). From the owner's back view: a short dark skirt a little inset, then a dome that is widest at its foot and rounds in all the way up (a superellipse of exponent 2.2 in section). */
const PROFILE: [number, number][] = [
  [0.93, 0],
  [0.93, SK],
  ...Array.from({ length: 13 }, (_, j): [number, number] => {
    const u = (j / 12) * (Math.PI / 2) * 0.985;
    return [Math.max(0.12, 0.995 * Math.cos(u) ** (2 / 2.2)), SK + (1 - SK) * Math.sin(u) ** (2 / 2.2)];
  }),
];

/** The stations along the length. */
const NZ = 28;
const STATIONS = spaced(NZ);

/** The rings: for each station, each point of the section, on the two sides. */
type Grid = [Pt, Pt][][];

export interface MouseColours {
  shade: string;
  crown: string;
  skirt: string;
}

/** The shell between two stations: its height and half width in the middle, and how fast the top rises and the half width grows toward the viewer (the outline's slope: its normal turns toward the viewer at the rounded rear). */
interface Span {
  i: number;
  hh: number;
  hw: number;
  gz: number;
  dw: number;
}

function spanAt(i: number): Span {
  const u0 = item(STATIONS, i),
    u1 = item(STATIONS, i + 1),
    um = (u0 + u1) / 2,
    run = (u1 - u0) * MOUSE.l;
  return {
    i,
    hh: MOUSE.h * heightAt(um),
    hw: (MOUSE.w / 2) * widthAt(um),
    gz: ((heightAt(u1) - heightAt(u0)) * MOUSE.h) / run,
    dw: ((widthAt(u1) - widthAt(u0)) * (MOUSE.w / 2)) / run,
  };
}

/** How far a tile lit `lit` is toward the crown's colour. */
const tone = (lit: number): number => Math.max(0, Math.min(1, 0.6 + 1.2 * (lit - 0.78)));

/** The light on the tile above the section's point `j` on the side `sg` (1 or -1). The tile's normal (x east, y up, z toward the viewer): the dome's slope across the width turned to face away from the outline, and the top line's slope along the length; lit from the west, above and a little from the front. */
function sideLight({ hh, hw, gz, dw }: Span, j: number, sg: number): number {
  const [k0, f0] = item(PROFILE, j),
    [k1, f1] = item(PROFILE, j + 1),
    T = ((f1 - f0) * hh) / Math.max(1e-3, (k0 - k1) * hw),
    fa = (f0 + f1) / 2,
    pl = Math.hypot(1, (dw * (k0 + k1)) / 2) || 1,
    nx = (sg * Math.min(T, 60)) / pl,
    nz = (((-dw * (k0 + k1)) / 2) * Math.min(T, 60)) / pl - gz * fa,
    nl = Math.hypot(nx, 1, nz);
  return (-0.5 * nx + 0.8 + 0.4 * nz) / nl / 1.025;
}

/** The tiles between two stations: both sides from the foot up, then the small flat crown between the two sides of the top ring. */
function spanTiles(grid: Grid, span: Span, { shade, crown, skirt }: MouseColours): Tile[] {
  const ring = (i: number, j: number): [Pt, Pt] => item(item(grid, i), j),
    { i, gz } = span,
    tiles: Tile[] = [];
  for (let j = 0; j + 1 < PROFILE.length; j++) {
    for (const side of [0, 1] as const) {
      const lit = sideLight(span, j, side === 0 ? 1 : -1);
      tiles.push({
        pts: [ring(i, j)[side], ring(i, j + 1)[side], ring(i + 1, j + 1)[side], ring(i + 1, j)[side]],
        col: j === 0 ? skirt : mix(shade, crown, tone(lit)),
      });
    }
  }
  const tp = PROFILE.length - 1;
  const topLit = (0.8 - 0.4 * gz) / Math.hypot(gz, 1) / 1.025;
  tiles.push({
    pts: [ring(i, tp)[0], ring(i, tp)[1], ring(i + 1, tp)[1], ring(i + 1, tp)[0]],
    col: mix(shade, crown, tone(topLit)),
  });
  return tiles;
}

/**
 * The body on the desk: its tiles by station from the far end (the buttons, painter's order) with each station's place along the length, the skirt's
 * top edge on the half toward the viewer only (the far half is behind the body), and every point of its rings.
 */
export function mouseBody(
  p: Placer,
  colours: MouseColours,
): { stations: { z: number; tiles: Tile[] }[]; near: Pt[]; points: Pt[] } {
  const grid: Grid = STATIONS.map((u) => {
    const z = (u - 0.5) * MOUSE.l,
      hh = MOUSE.h * heightAt(u),
      hw = (MOUSE.w / 2) * widthAt(u);
    return PROFILE.map(([k, f]): [Pt, Pt] => [p(hw * k, z, f * hh), p(-hw * k, z, f * hh)]);
  });
  const front = grid.slice(NZ >> 1);
  return {
    stations: Array.from({ length: NZ }, (_, i) => ({
      z: (item(STATIONS, i) - 0.5) * MOUSE.l,
      tiles: spanTiles(grid, spanAt(i), colours),
    })),
    near: [...front.map((st) => item(st, 1)[0]), ...front.toReversed().map((st) => item(st, 1)[1])],
    points: grid.flat().flat(),
  };
}

/** The height of the mouse's shell at a point `(x across, z toward the viewer)` of its plan: the dome's section (a superellipse of exponent 2.2) at that station, scaled to the top line there. */
export const shellH = (x: number, z: number): number => {
  const u = z / MOUSE.l + 0.5,
    hw = (MOUSE.w / 2) * widthAt(u),
    k = Math.min(0.995, Math.abs(x) / Math.max(1, hw));
  return MOUSE.h * heightAt(u) * (SK + (1 - SK) * (1 - (k / 0.995) ** 2.2) ** (1 / 2.2));
};
