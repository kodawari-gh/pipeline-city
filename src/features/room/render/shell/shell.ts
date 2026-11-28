/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
import type { Graphics } from 'pixi.js';
import { mix } from '@/core/render/ink';
import * as perspective from './persp';
import type { Theme } from '@/core/render/theme';

// The room's shell: the ceiling with its crown moulding, the baseboard and the floor. A tall screen (a phone in portrait shows four times the height of the
// room) must show a room, not a void, and no edge of the picture: the ceiling and the floor run on past any view as a flat dark that the gradient has
// already reached, so there is nothing to see the end of. The wall between them is the slat wall (`wall.ts`).

export interface ShellBox {
  /** Where the wall meets the ceiling and the floor (world y). */
  ceil: number;
  floor: number;
}

/** The crown moulding under the ceiling and the baseboard over the floor: their heights. */
export const TRIM = { crown: 520, base: 440 };
/** How far the ceiling and the floor take to reach their flat far colour. */
export const FADE = { ceil: 3600, floor: 5400 };
/** The floorboards: each is `step` of the way to the viewer deeper than the one before (equal depths in the room, so in the perspective of `persp.ts` they widen toward the viewer), and there are `count` of them (the floor is flat beyond). A board's butt joints are `length` apart on the wall's plane. */
export const BOARD = { step: 0.045, count: 12, length: 4200 };

export interface ShellLook {
  /** The ceiling next to the wall and far from it. */
  ceilNear: string;
  ceilFar: string;
  /** The floor next to the wall and far from it, the two tones of the boards and the seams. */
  floorNear: string;
  floorFar: string;
  boardA: string;
  boardB: string;
  seam: string;
  /** The crown moulding and the baseboard. */
  trim: string;
  trimLo: string;
  trimHi: string;
}

export const shellLook = (_T: Theme): ShellLook => ({
  ceilNear: '#0c1122',
  ceilFar: '#04060e',
  floorNear: '#2a1f22',
  floorFar: '#07080f',
  boardA: '#2d2125',
  boardB: '#251b1f',
  seam: '#07090f',
  trim: '#3d3036',
  trimLo: '#241b20',
  trimHi: '#5a4a50',
});

/** The depth below the floor line (world units) of the top of floorboard `k` (0 is the first seam, where the first board begins), for an eye `h` above the floor line: the seam is `k` steps of the way to the viewer, so it is at the scale `1 / (1 - k step)` of the floor plane. */
export function boardTop(k: number, h: number): number {
  return h * (1 / (1 - k * BOARD.step) - 1);
}

const BIG = 90_000,
  BANDS = 16;

/** A vertical gradient as flat bands (no canvas: it is also built in tests): from `y0` to `y1`, the colour going from `a` to `b`. */
function bands(g: Graphics, { y0, y1 }: { y0: number; y1: number }, { a, b }: { a: string; b: string }) {
  const h = (y1 - y0) / BANDS;
  for (let k = 0; k < BANDS; k++) {
    g.rect(-BIG, y0 + k * h, 2 * BIG, h + 2).fill({ color: mix(a, b, (k + 0.5) / BANDS) });
  }
}

/** The ceiling: above `ceil`, the colour next to the wall fading to the far colour, then flat; boards run along it toward the vanishing point like the floor's, fading out with it. */
export function drawCeiling(g: Graphics, T: Theme, B: ShellBox & perspective.Persp): void {
  const L = shellLook(T),
    hc = B.yH - B.ceil;
  g.rect(-BIG, B.ceil - BIG, 2 * BIG, BIG - FADE.ceil).fill({ color: L.ceilFar });
  bands(g, { y0: B.ceil - FADE.ceil, y1: B.ceil }, { a: L.ceilFar, b: L.ceilNear });
  for (let k = 0; k < BOARD.count; k++) {
    const ya = B.ceil - boardTop(k, hc),
      yb = B.ceil - boardTop(k + 1, hc),
      sa = (B.yH - ya) / hc,
      sb = (B.yH - yb) / hc,
      a = 1 - (B.ceil - ya) / FADE.ceil;
    if (a <= 0) {
      break;
    }
    g.rect(-BIG, yb, 2 * BIG, ya - yb).fill({ color: L.trimLo, alpha: (k % 2 ? 0.05 : 0.02) * a * 2 });
    g.rect(-BIG, ya - 5, 2 * BIG, 7).fill({ color: L.seam, alpha: 0.35 * a });
    const off = (((Math.sin(k * 7.13 + 2.1) * 43_758.5453) % 1) + 1) % 1;
    for (let x = B.vx - 60_000 + off * BOARD.length; x < B.vx + 60_000; x += BOARD.length * 1.3) {
      g.poly([
        perspective.spreadX(B, x, sa),
        ya,
        perspective.spreadX(B, x, sa) + 6,
        ya,
        perspective.spreadX(B, x, sb) + 6 * sb,
        yb,
        perspective.spreadX(B, x, sb),
        yb,
      ]).fill({ color: L.seam, alpha: 0.28 * a });
    }
  }
}

/** The crown moulding: a lit strip under the ceiling with a shadow line under it, over the top of the slats. */
export function drawCrown(g: Graphics, T: Theme, B: ShellBox): void {
  const L = shellLook(T),
    y = B.ceil,
    h = TRIM.crown;
  g.rect(-BIG, y, 2 * BIG, h).fill({ color: L.trim });
  g.rect(-BIG, y, 2 * BIG, h * 0.22).fill({ color: L.trimHi, alpha: 0.5 });
  g.rect(-BIG, y + h * 0.72, 2 * BIG, h * 0.28).fill({ color: L.trimLo, alpha: 0.75 });
  g.rect(-BIG, y + h, 2 * BIG, 150).fill({ color: '#000000', alpha: 0.35 }); // the shadow it throws on the wall
}

/** The baseboard over the foot of the wall, and the floor: boards that widen away from the wall, each with its seam and some butt joints, darkening to the far colour. */
export function drawFloor(g: Graphics, T: Theme, B: ShellBox & perspective.Persp): void {
  const L = shellLook(T),
    y0 = B.floor,
    depth = FADE.floor,
    h = y0 - B.yH;
  // the floor's colour, from the wall out
  g.rect(-BIG, y0 + depth, 2 * BIG, BIG).fill({ color: L.floorFar });
  bands(g, { y0, y1: y0 + depth }, { a: L.floorNear, b: L.floorFar });
  // the boards: two tones, a seam between them, and a butt joint here and there
  // (the butt joints run toward the vanishing point, like every other line on the floor that goes away from the viewer)
  for (let k = 0; k < BOARD.count; k++) {
    const ya = y0 + boardTop(k, h),
      yb = y0 + boardTop(k + 1, h),
      d = yb - ya,
      sa = perspective.floorScale(B, y0, ya),
      sb = perspective.floorScale(B, y0, yb);
    if (ya > y0 + depth) {
      break;
    }
    g.rect(-BIG, ya, 2 * BIG, d).fill({
      color: k % 2 ? L.boardB : L.boardA,
      alpha: Math.max(0, 0.9 * (1 - (ya - y0) / depth)),
    });
    g.rect(-BIG, ya, 2 * BIG, Math.max(5, d * 0.03)).fill({ color: L.seam, alpha: 0.7 });
    const off = (((Math.sin(k * 12.9898 + 1.3) * 43_758.5453) % 1) + 1) % 1,
      jw = Math.max(5, d * 0.025);
    for (
      let x = B.vx - 60_000 + off * BOARD.length;
      x < B.vx + 60_000;
      x += BOARD.length * (0.8 + 0.5 * ((((Math.sin(x * 0.001 + k) * 9999) % 1) + 1) % 1))
    ) {
      const xa = perspective.spreadX(B, x, sa),
        xb = perspective.spreadX(B, x, sb);
      g.poly([xa, ya, xa + jw, ya, xb + jw * sb, yb, xb, yb]).fill({ color: L.seam, alpha: 0.5 });
    }
  }
  // where the wall meets the floor: the baseboard, and the dark the corner holds
  g.rect(-BIG, y0 - TRIM.base, 2 * BIG, TRIM.base).fill({ color: L.trim });
  g.rect(-BIG, y0 - TRIM.base, 2 * BIG, TRIM.base * 0.2).fill({ color: L.trimHi, alpha: 0.4 });
  g.rect(-BIG, y0 - TRIM.base * 0.28, 2 * BIG, TRIM.base * 0.28).fill({ color: L.trimLo, alpha: 0.7 });
  g.rect(-BIG, y0, 2 * BIG, 260).fill({ color: '#000000', alpha: 0.5 });
}
