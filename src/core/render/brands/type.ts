// The brands' wordmarks (docs/brands/README.md): one stroke-built type family, cut per brand. A glyph is a skeleton (lines and rounded
// corners) stroked `s` wide inside its box: cap height 1, baseline at y = 1, y down. The style's `round` sets the corner radius of the curved
// letters (0 square and technical, 1 fully round and geometric), `wide` their width, `s` the weight, `ends` cut or soft stroke ends.
// Diagonals run past the band and the box clips them, so their ends are flat and flush with the baseline and the cap line.
import type { Ctx } from './kit';
import { CAPS } from './typecaps';
import { DIGITS, MARKS } from './typedigits';
import { LOWER } from './typelower';
import { addRun } from './typepath';
import type { G, Glyph } from './typeglyph';
import { DSC } from './typeshapes';

export interface TypeStyle {
  /** Weight: the stroke width as a share of the cap height (0.07 hairline .. 0.23 black). */
  s: number;
  /** Corner radius of the curved letters: 0 square (technical) .. 1 full round (geometric). */
  round: number;
  /** Width of the letters (1 normal, 1.3 extended, 0.88 condensed). */
  wide: number;
  /** Lean: x moved per unit up (0.2 leans right). */
  slant: number;
  /** Extra space between the letters, as a share of the cap height. */
  track: number;
  /** Stroke ends and joins: `cut` square and flush (the default) or `soft` round. */
  ends?: 'cut' | 'soft';
  /** Lowercase x-height, as a share of the cap height (default 0.7). */
  xh?: number;
  /** Glyph alternates by letter, e.g. `{ A: 'lambda' }` (no crossbar): see the glyphs (typecaps.ts, typelower.ts). */
  alt?: Readonly<Record<string, string>>;
  /** In the brand's own word only: the letters (by index) printed in the accent. */
  lit?: readonly number[];
  /** In the brand's own word only: the dots of i and j printed in the accent. */
  litDots?: boolean;
}

const GLYPHS: Record<string, Glyph> = { ...CAPS, ...DIGITS, ...MARKS, ...LOWER };

/** True when every letter of `text` has a glyph (else the caller sets it in a font). */
export function hasGlyphs(text: string): boolean {
  for (const ch of text) {
    if (!(ch in GLYPHS)) {
      return false;
    }
  }
  return true;
}

const glyphW = (gl: Glyph, st: TypeStyle) => {
  if (gl.fixed) {
    return gl.w * st.wide;
  }
  return gl.w === 0 ? st.s : gl.w * st.wide + st.s * 0.6;
};
const gap = (st: TypeStyle, a: Glyph, b: Glyph) => st.track + 0.05 + st.s * 0.25 + (a.sb?.[1] ?? 0) + (b.sb?.[0] ?? 0);

/** The width of `text` set in `st`, in cap heights, its lean included. */
export function typeWidth(text: string, st: TypeStyle): number {
  let w = 0,
    prev: Glyph | null = null;
  for (const ch of text) {
    const gl = GLYPHS[ch];
    if (!gl) {
      continue;
    }
    if (prev) {
      w += gap(st, prev, gl);
    }
    w += glyphW(gl, st);
    prev = gl;
  }
  return w + Math.max(0, st.slant);
}

export interface SetOpts {
  st: TypeStyle;
  /** The word's left end. */
  x: number;
  /** The middle of the cap height. */
  y: number;
  /** The cap height in px. */
  cap: number;
  ink: string;
  /** The accent for the lit letters and dots (null: they take the ink). */
  acc?: string | null;
  lit?: readonly number[] | undefined;
  litDots?: boolean | undefined;
}

/** The pen one glyph draws with, `W` wide in `st`: its box and its strokes. Its dots are collected in `dots`. */
function glyphPen(c: G['c'], st: TypeStyle, { ch, W, dots }: { ch: string; W: number; dots: [number, number][] }): G {
  const { s } = st,
    h = s / 2;
  const g: G = {
    c,
    W,
    s,
    h,
    l: h,
    r: W - h,
    cx: W / 2,
    b: 1 - h,
    x0: 1 - (st.xh ?? 0.7),
    d: 1 + DSC - h,
    alt: st.alt?.[ch],
    round: st.round,
    R: (bw, bh) => (st.round * Math.max(0, Math.min(bw, bh))) / 2,
    P: (...run) => {
      addRun(c, s * 2.5, run);
    },
    L: ([ax, ay], [bx, by], ext = 0) => {
      g.P([ax, ay, bx, by], 0, { ext });
    },
    hx: (run, rise) => (h * Math.hypot(run, rise)) / Math.max(1e-6, rise),
    dot: (dx, dy) => {
      dots.push([dx, dy]);
    },
    cut: (y) => {
      c.stroke();
      c.beginPath();
      c.rect(-1, y, W + 2, 4);
      c.clip();
      c.beginPath();
    },
  };
  return g;
}

/** Draws one glyph at the origin, clipped to its box: its strokes in `color`, then its dots in `dotColor`. */
function drawGlyph(
  c: G['c'],
  gl: Glyph,
  { ch, st, color, dotColor }: { ch: string; st: TypeStyle; color: string; dotColor: string },
) {
  const dots: [number, number][] = [];
  const g = glyphPen(c, st, { ch, W: glyphW(gl, st), dots }),
    top = gl.x ? g.x0 : 0;
  c.beginPath();
  c.rect(0, top, g.W, (gl.desc ? 1 + DSC : 1) - top);
  c.clip();
  c.beginPath();
  c.strokeStyle = color;
  gl.draw(g);
  c.stroke();
  if (dots.length > 0) {
    c.beginPath();
    for (const [dx, dy] of dots) {
      c.moveTo(dx, dy - 0.001);
      c.lineTo(dx, dy + 0.001);
    }
    c.strokeStyle = dotColor;
    c.stroke();
  }
}

/** Sets `text`: its left end at `x`, its cap height `cap` px and centred on `y`. Returns the width in px. */
export function setType(c: Ctx, text: string, o: SetOpts): number {
  const { st, cap, ink } = o,
    soft = st.ends === 'soft',
    { s } = st;
  c.save();
  c.translate(o.x, o.y + cap / 2);
  if (st.slant) {
    c.transform(1, 0, -st.slant, 1, 0, 0);
  }
  c.scale(cap, cap);
  c.translate(0, -1);
  c.lineWidth = s;
  c.lineCap = soft ? 'round' : 'square';
  c.lineJoin = soft ? 'round' : 'miter';
  c.miterLimit = 12;
  let gx = 0,
    prev: Glyph | null = null,
    i = -1;
  for (const ch of text) {
    i++;
    const gl = GLYPHS[ch];
    if (!gl) {
      continue;
    }
    if (prev) {
      gx += gap(st, prev, gl);
    }
    const acc = o.acc ?? '';
    const color = o.lit?.includes(i) === true && acc !== '' ? acc : ink;
    c.save();
    c.translate(gx, 0);
    drawGlyph(c, gl, { ch, st, color, dotColor: o.litDots === true && acc !== '' ? acc : color });
    c.restore();
    gx += glyphW(gl, st);
    prev = gl;
  }
  c.restore();
  return (gx + Math.max(0, st.slant)) * cap;
}
