// Where the air tags' pills go: whole inside the view, and clear of the pills placed before them.
import type { AirTag, TagView } from './tagTypes';

/** Gap (CSS px) kept between pills. Also the step a pill climbs to clear another one. */
const GAP = 4;
/** Most steps a pill climbs to dodge an earlier pill. Keeps the work bounded. */
const MAX_STEPS = 12;
/** How much of its own width a pill sits left of its point, by anchor. */
const SHIFT = { c: 0.5, l: 0, r: 1 } as const;

export interface Box {
  l: number;
  t: number;
  r: number;
  b: number;
}

/** A pill's size and the screen point it hangs from, CSS px. */
export interface Pill {
  x: number;
  y: number;
  w: number;
  h: number;
  anchor: NonNullable<AirTag['anchor']>;
}

interface Want {
  left: number;
  top: number;
  w: number;
  h: number;
}

/** True when a box would touch a placed one, with the gap kept around it. */
function overlaps({ left, top, w, h }: Want, placed: readonly Box[]): boolean {
  return placed.some((p) => left < p.r + GAP && left + w > p.l - GAP && top < p.b + GAP && top + h > p.t - GAP);
}

/**
 * Where a pill settles: it climbs while it clashes with a placed one. It never climbs past `floor` (the foot of the HUD bar): there it turns
 * and goes down instead. With no floor this is the plain climb.
 */
function settle(want: Want, placed: readonly Box[], floor: number): number {
  let { top } = want,
    dir = -1;
  if (top < floor) {
    top = floor;
    dir = 1;
  }
  for (let s = 0; s < MAX_STEPS && overlaps({ ...want, top }, placed); s++) {
    top += dir * (want.h + GAP);
    if (dir < 0 && top < floor) {
      top = floor;
      dir = 1;
    }
  }
  return top;
}

/** Slide a pill in from the edge so it stays whole inside the view. */
function fitX(left: number, w: number, view: TagView): number {
  const min = view.left + 4;
  const max = view.left + view.width - 4 - w;
  if (max < min) {
    return min; // wider than the view: left-align it
  }
  return Math.min(Math.max(left, min), max);
}

/** Under its tag's pill (`ref`): it climbs no higher, it goes down while it clashes. */
function below(want: Want, placed: readonly Box[]): number {
  let { top } = want;
  for (let s = 0; s < MAX_STEPS && overlaps({ ...want, top }, placed); s++) {
    top += want.h + GAP;
  }
  return top;
}

/** The box a pill takes: under the pill `ref` when it has one, else at its point. */
export function placePill(
  { x, y, w, h, anchor }: Pill,
  ref: Box | undefined,
  { view, placed }: { view: TagView; placed: readonly Box[] },
): Box {
  const left = fitX(ref ? ref.l : x - w * SHIFT[anchor], w, view);
  const top = ref
    ? below({ left, top: ref.b + GAP, w, h }, placed)
    : settle({ left, top: y - h / 2, w, h }, placed, view.minTop ?? -Infinity);
  return { l: left, t: top, r: left + w, b: top + h };
}
