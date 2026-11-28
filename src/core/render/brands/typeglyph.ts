// The wordmark font's glyph contract (type.ts): what a glyph is and the tools it draws with.
import type { Ctx } from './kit';

/** A point of a glyph's skeleton, in the glyph's box. */
type Pt = readonly [number, number];

/**
 * What a stroke does beyond its corner radii. `closed`: it closes on itself. `ext`: 1 runs the start past its point, 2 the end, 3 both (the
 * box clips them flat). `trim`: the lengths cut off an open path's start and end (a terminal that stops part way round a curve).
 */
interface RunOpts {
  closed?: boolean;
  ext?: number;
  trim?: Pt;
}

/** The tools a glyph draws with, in its box (`W` wide, cap height 1, y down). Skeleton bounds: `l r` (sides), `b` (baseline), `h` (half the weight). */
export interface G {
  c: Ctx;
  W: number;
  s: number;
  h: number;
  l: number;
  r: number;
  cx: number;
  b: number;
  /** The outer top of the x-height band (1 - xh). */
  x0: number;
  /** The descender's skeleton bottom. */
  d: number;
  /** The glyph's alternate, if the style picks one. */
  alt: string | undefined;
  round: number;
  /** The style's corner radius for a skeleton shape `bw` by `bh`. */
  R: (bw: number, bh: number) => number;
  /**
   * A sub-path through `pts` (x0, y0, x1, y1...), each corner rounded to its radius: `rad` one radius for all, or one per corner (for an open
   * path, its inner points only).
   */
  P: (pts: readonly number[], rad?: number | readonly number[], o?: RunOpts) => void;
  /** A straight stroke; `ext` as for `P`. */
  L: (from: Pt, to: Pt, ext?: number) => void;
  /** The horizontal half-width of a diagonal stroke that runs `run` across for `rise` down. */
  hx: (run: number, rise: number) => number;
  /** A dot (i, j, full stop), its centre at (x, y), as wide as the stroke. */
  dot: (x: number, y: number) => void;
  /** Strokes what is drawn so far, then clips what follows to y >= `y` (arms that must stop at the x-height). */
  cut: (y: number) => void;
}

export interface Glyph {
  /** Width before the style's `wide` and weight (0: as wide as the stroke). */
  w: number;
  draw: (g: G) => void;
  /** It reaches below the baseline. */
  desc?: true;
  /** It lives in the x-height band only (the box clips at the x-height). */
  x?: true;
  /** Fixed width: not scaled by the weight (the space). */
  fixed?: true;
  /** Side bearings added to the spacing, left and right (negative pulls the neighbours in). */
  sb?: readonly [number, number];
}
