/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
import { FillGradient, Text } from 'pixi.js';
import type * as pixiTypes from 'pixi.js';

import { currentTextResolution, registerLabel } from './camera';
import { must } from './must';
import { num } from './three/cloth/num';

// Small drawing helpers shared by the art builders.

/** The gradients made while `collectGradients` runs (null outside one): their textures belong to the art that was built with them. */
let owned: FillGradient[] | null = null;
/** Runs `build` and returns what it made with the gradients it made (a baker frees them with its art: `ArtBaker`). */
export function collectGradients<T>(build: () => T): [T, FillGradient[]] {
  const prev = owned,
    mine: FillGradient[] = [];
  owned = mine;
  try {
    return [build(), mine];
  } finally {
    owned = prev;
  }
}
const track = <G extends FillGradient>(g: G): G => {
  owned?.push(g);
  return g;
};

export const MONO = '"JetBrains Mono", ui-monospace, Consolas, "Courier New", monospace';
export const HEAD = '"Chakra Petch", system-ui, sans-serif';

export interface BoxOpts {
  fill?: string | null;
  stroke?: string | null;
  lw?: number;
  fa?: number;
  sa?: number;
}

// oxlint-disable-next-line eslint/max-params -- mirrors Pixi's positional `Graphics.roundRect(x, y, w, h, r)`, plus its paint
export function box(
  g: pixiTypes.Graphics,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  o: BoxOpts,
): pixiTypes.Graphics {
  g.roundRect(x, y, w, h, r);
  return paint(g, o);
}

/** Fills and strokes the shape just drawn with the colours `o` gives (none for a missing or empty one). */
function paint(g: pixiTypes.Graphics, { fill, stroke, lw, fa, sa }: BoxOpts): pixiTypes.Graphics {
  if (typeof fill === 'string' && fill !== '') {
    g.fill({ color: fill, alpha: fa ?? 1 });
  }
  if (typeof stroke === 'string' && stroke !== '') {
    g.stroke({ width: lw ?? 6, color: stroke, alpha: sa ?? 1 });
  }
  return g;
}

// oxlint-disable-next-line eslint/max-params -- mirrors Pixi's positional `Graphics.circle(x, y, r)`, plus its paint
export function disc(g: pixiTypes.Graphics, x: number, y: number, r: number, o: BoxOpts): pixiTypes.Graphics {
  g.circle(x, y, r);
  return paint(g, o);
}

/** A dashed polyline (Pixi Graphics has no line dash). Caller strokes afterwards. */
export function dashed(
  g: pixiTypes.Graphics,
  pts: [number, number][],
  { dash, gap, offset = 0 }: { dash: number; gap: number; offset?: number },
): void {
  let carry = -offset;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = must(pts[i - 1], 'dash point'),
      [x1, y1] = must(pts[i], 'dash point');
    const len = Math.hypot(x1 - x0, y1 - y0),
      ux = (x1 - x0) / len,
      uy = (y1 - y0) / len;
    let s = 0;
    while (s < len) {
      const phase = (((carry + s) % (dash + gap)) + dash + gap) % (dash + gap);
      if (phase < dash) {
        const e = Math.min(len, s + (dash - phase));
        g.moveTo(x0 + ux * s, y0 + uy * s).lineTo(x0 + ux * e, y0 + uy * e);
        s = e;
      } else {
        s += dash + gap - phase;
      }
    }
    carry += len;
  }
}

// oxlint-disable-next-line eslint/max-params -- text primitive in the order of `box` and `disc`; its optional look is already `o`
export function label(
  str: string,
  x: number,
  y: number,
  size: number,
  color: string,
  o: {
    a?: number;
    head?: boolean;
    anchor?: [number, number];
    weight?: pixiTypes.TextStyleFontWeight;
    align?: 'left' | 'center' | 'right';
    /** The smallest size (px on screen) it is shown at; smaller fades out (6 by default). */ minPx?: number;
  } = {},
): Text {
  const head = o.head === true;
  const style: pixiTypes.TextStyleOptions = {
    fontFamily: head ? HEAD : MONO,
    fontSize: size,
    fill: color,
    fontWeight: o.weight ?? (head ? '700' : '500'),
    align: o.align ?? 'left',
  };
  const t = new Text({ text: str, style, resolution: currentTextResolution() });
  t.anchor.set(...(o.anchor ?? [0, 0.5]));
  t.position.set(x, y);
  t.alpha = o.a ?? 1;
  registerLabel(t);
  return t;
}

/** The line a linear gradient runs along (local space); (0,0) to (0,1) runs top to bottom. */
interface GradientLine {
  to?: [number, number];
  from?: [number, number];
}

/** A circle a radial gradient spreads in (local space, stretched to the shape's box). */
interface GradientSpot {
  centre?: [number, number];
  radius?: number;
}

/** A linear gradient over the shape it fills (local space): `a` at the start, `b` at the end of the line. */
export const lgrad = (a: string, b: string, { to = [0, 1], from = [0, 0] }: GradientLine = {}): FillGradient =>
  track(
    new FillGradient({
      type: 'linear',
      start: { x: from[0], y: from[1] },
      end: { x: to[0], y: to[1] },
      colorStops: [
        { offset: 0, color: a },
        { offset: 1, color: b },
      ],
      textureSpace: 'local',
    }),
  );

/** A radial gradient over the shape it fills (local space, stretched to its box): `inner` at the centre, `outer` at the edge. */
export const rgrad = (
  inner: string,
  outer: string,
  { centre = [0.5, 0.5], radius = 0.5 }: GradientSpot = {},
): FillGradient =>
  track(
    new FillGradient({
      type: 'radial',
      center: { x: centre[0], y: centre[1] },
      innerRadius: 0,
      outerCenter: { x: centre[0], y: centre[1] },
      outerRadius: radius,
      colorStops: [
        { offset: 0, color: inner },
        { offset: 1, color: outer },
      ],
      textureSpace: 'local',
    }),
  );

/** Linear blend of two #rrggbb colours (other CSS colour forms fall back to `a`). */
export function mix(a: string, b: string, t: number): string {
  const pa = hex(a),
    pb = hex(b);
  if (!pa || !pb) {
    return a;
  }
  const k = Math.max(0, Math.min(1, t));
  const c = pa.map((v, i) => Math.round(v + (num(pb, i) - v) * k));
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

function hex(s: string): number[] | null {
  let h = /^#(?<hex>[0-9a-f]{3}|[0-9a-f]{6})$/iu.exec(s.trim())?.groups?.['hex'];
  if (h === undefined) {
    return null;
  }
  if (h.length === 3) {
    h = h
      .split('')
      .map((c) => c + c)
      .join('');
  }
  const n = Number.parseInt(h, 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
}
