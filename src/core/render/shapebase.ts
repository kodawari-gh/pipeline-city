import type { Rect } from './camera';

// The types and the rectangle geometry shared by the files behind `shape.ts`.

export type Pt = [number, number];

export interface Shape {
  /** The smallest box round the silhouette. */
  readonly bounds: Rect;
  /** About how thick the thing is, for the reach a small or thin one is given; unknown (the box tells) for plain geometry. */
  readonly thickness?: number | undefined;
  /** World distance from the point to the silhouette: 0 on it, growing outside. */
  dist: (x: number, y: number) => number;
  /** Closed polygons at distance `e` outside the silhouette (the hover ring), or null when the caller should draw its rounded box round `bounds`. */
  outline: (e: number) => Pt[][] | null;
}

/** How far the margin of a field shape reaches (world units): the largest growth a hit test or a ring will ask for. */
export const SHAPE_PAD = 280;

export const rectDist = (r: Rect, x: number, y: number): number =>
  Math.hypot(Math.max(r.x - x, 0, x - r.x - r.w), Math.max(r.y - y, 0, y - r.y - r.h));

/** The smallest rectangle round all of them. */
export const unionRect = (rs: Rect[]): Rect => {
  const x0 = Math.min(...rs.map((r) => r.x)),
    y0 = Math.min(...rs.map((r) => r.y)),
    x1 = Math.max(...rs.map((r) => r.x + r.w)),
    y1 = Math.max(...rs.map((r) => r.y + r.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
};

export const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
