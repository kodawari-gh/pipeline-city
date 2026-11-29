// The geometry of a die plan that every painter shares: the shape of a block and a link, the cell rectangles of a block's grid, and the traces of a link.
// Pure: `dieart.ts` re-exports it.

import type * as cpuplan from '../core/cpuplan';
import { isTall } from './glyphgeom';

/** What the art needs of a block and a link, so a CPU die and a GPU card are drawn by the same code (`planFar`, `planNear`). */
export interface PlanBlock {
  id: string;
  kind: string;
  label: string;
  sub?: string;
  rect: cpuplan.Rect;
  grid?: cpuplan.Grid;
}
export interface PlanLink {
  id: string;
  kind: string;
  pts: cpuplan.Pt[];
  lanes: number;
}

/** The space above the cells: little for a tall block (its name is beside them), a fixed band for a high one, else a share of the height. */
function headroom(r: cpuplan.Rect, tall: boolean): number {
  if (tall) {
    return 8;
  }
  return r.h >= 70 ? 44 : r.h * 0.55;
}

/** The cell rectangles of a block's grid (die coordinates, in entry order, row by row), under the block's name (beside it for a tall block). */
export function cellRects(b: PlanBlock): cpuplan.Rect[] {
  const g = b.grid;
  if (!g) {
    return [];
  }
  const r = b.rect;
  const tall = isTall(b);
  const gx = r.x + (tall ? 22 : 8),
    gy = r.y + headroom(r, tall),
    gw = r.w - (tall ? 30 : 16),
    gh = r.y + r.h - 6 - gy;
  if (gw <= 8 || gh <= 6) {
    return [];
  }
  const cw = gw / g.cols,
    ch = gh / g.rows;
  return Array.from({ length: g.count }, (_, k) => ({
    x: gx + (k % g.cols) * cw + 1,
    y: gy + Math.floor(k / g.cols) * ch + 1,
    w: Math.max(1.5, cw - 2),
    h: Math.max(1.5, ch - 2),
  }));
}

/** The normal of each segment of an orthogonal polyline. */
function normals(pts: cpuplan.Pt[]): cpuplan.Pt[] {
  const out: cpuplan.Pt[] = [];
  let prev: cpuplan.Pt | undefined;
  for (const p of pts) {
    if (prev) {
      out.push([-Math.sign(p[1] - prev[1]), Math.sign(p[0] - prev[0])]);
    }
    prev = p;
  }
  return out;
}

/** A corner moved by `o` along the normals of the segments before (`a`) and after (`b`) it. */
function miter(
  p: cpuplan.Pt,
  o: number,
  { a, b }: { a: cpuplan.Pt | undefined; b: cpuplan.Pt | undefined },
): cpuplan.Pt {
  let [x, y] = p;
  if (a) {
    x += a[0] * o;
    y += a[1] * o;
  }
  // (a straight corner moves once: the second normal counts only where the line turns, or at the start)
  if (b && (!a || a[0] !== b[0] || a[1] !== b[1])) {
    x += b[0] * o;
    y += b[1] * o;
  }
  return [x, y];
}

/** An orthogonal polyline moved sideways by `o` (a miter at every corner). */
export function offsetPts(pts: cpuplan.Pt[], o: number): cpuplan.Pt[] {
  if (o === 0) {
    return pts;
  }
  const seg = normals(pts);
  return pts.map((p, i) => miter(p, o, { a: seg[i - 1], b: seg[i] }));
}

/** Spacing of the traces of a bundle. */
export const LANE_GAP = 3.2;

/** The traces of a link: one polyline per lane. */
export function laneLines(l: Pick<PlanLink, 'pts' | 'lanes'>): cpuplan.Pt[][] {
  return Array.from({ length: l.lanes }, (_, k) => offsetPts(l.pts, (k - (l.lanes - 1) / 2) * LANE_GAP));
}
