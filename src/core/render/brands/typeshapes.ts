// The shapes that many glyphs of the wordmark font (type.ts) share (`y0` the band's outer top: 0 for caps, x0 for lowercase).
import type { G } from './typeglyph';

/** The descender's depth below the baseline, in cap heights. */
export const DSC = 0.26;

/** A shape many glyphs share, drawn from the band's outer top `y0`. */
type Shape = (g: G, y0: number) => void;
/** The glyph that is one shared shape over the cap band (caps and digits). */
export const atCap =
  (shape: Shape): ((g: G) => void) =>
  (g) => {
    shape(g, 0);
  };
/** The glyph that is one shared shape over the x-height band (lowercase). */
export const atX =
  (shape: Shape): ((g: G) => void) =>
  (g) => {
    shape(g, g.x0);
  };
/** The full-height stem on the left side (I, l). */
export const stem = (g: G): void => {
  g.L([g.l, g.h], [g.l, g.b]);
};

/**
 * The length to trim off a stroke end so that it stops `f` of the way round a corner of radius `k`, after a straight run `run` (an open
 * terminal: c, e, s, 3...). The stroke's cap is allowed for, so the gap shows at every weight.
 */
export const term = (g: G, { run, k, f }: { run: number; k: number; f: number }): number =>
  Math.max(0, run) + (k > 1e-6 ? f * k * (Math.PI / 2) + g.h * Math.min(1, k / g.s) : 0);

export const bowl = (g: G, y0: number): void => {
  const { l, r, b, h } = g,
    t = y0 + h;
  g.P([l, t, r, t, r, b, l, b], g.R(r - l, b - t), { closed: true });
};
export const cee = (g: G, y0: number): void => {
  const { l, r, b, h } = g,
    t = y0 + h,
    k = g.R(r - l, b - t),
    ym = (t + b) / 2,
    cut = term(g, { run: ym - t - k, k, f: 0.5 });
  g.P([r, ym, r, t, l, t, l, b, r, b, r, ym], k, { trim: [cut, cut] });
};
export const ess = (g: G, y0: number): void => {
  const { l, r, b, h } = g,
    t = y0 + h,
    m = t + (b - t) * 0.49,
    ku = g.R(r - l, m - t),
    kl = g.R(r - l, b - m);
  // a square S keeps short spurs at its ends (else it reads as a 5); a round one opens its ends part way round the curve
  const end = (bh: number, k: number) => {
    const spur = bh * 0.3 * Math.max(0, 1 - g.round * 3);
    return spur > 0 ? Math.max(0, bh - k - spur) : term(g, { run: bh - k, k, f: 0.42 });
  };
  g.P([r, m, r, t, l, t, l, m, r, m, r, b, l, b, l, m], [ku, ku, ku, kl, kl, kl], {
    trim: [end(m - t, ku), end(b - m, kl)],
  });
};
export const vee = (g: G, y0: number): void => {
  const { W, s } = g,
    ft = s * 0.8,
    run = W / 2 - ft / 2,
    hx = g.hx(run, 1 - y0);
  g.L([hx, y0], [run + hx, 1], 3);
  g.L([W - hx, y0], [W - run - hx, 1], 3);
};
export const dub = (g: G, y0: number): void => {
  const { W, s } = g,
    ft = s * 0.7,
    q = W / 4,
    run = q - ft / 2,
    hx = g.hx(run, 1 - y0);
  g.P([hx, y0, q, 1 + ft, W / 2, y0, W - q, 1 + ft, W - hx, y0], 0, { ext: 3 });
};
export const ex = (g: G, y0: number): void => {
  const { W, h } = g,
    hx = g.hx(W - 2 * h, 1 - y0);
  g.L([hx, y0], [W - hx, 1], 3);
  g.L([W - hx, y0], [hx, 1], 3);
};
export const zed = (g: G, y0: number): void => {
  const { l, r, b, h } = g,
    t = y0 + h;
  g.P([l, t, r, t, l, b, r, b]);
};
/** An arch from the stem at `x0` over to `x1` and down (n, h, m). */
export const arch = (g: G, [x0, x1]: readonly [number, number], y0: number): void => {
  const { b, h } = g,
    t = y0 + h,
    k = g.R(x1 - x0, b - t);
  g.P([x0, b, x0, t, x1, t, x1, b], k);
};
/** The x-height top skeleton line. */
export const xt = (g: G): number => g.x0 + g.h;
/** The centre of an i or j dot, above the x-height. */
export const dotY = (g: G): number => g.x0 - g.s * 0.8 - g.h;
