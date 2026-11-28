// The digits and marks of the wordmark font (type.ts).
import { atCap, bowl, term } from './typeshapes';
import type { Glyph } from './typeglyph';

export const DIGITS: Record<string, Glyph> = {
  0: { w: 0.6, draw: atCap(bowl) },
  1: {
    w: 0.4,
    sb: [-0.04, 0],
    draw: (g) => {
      const { l, r, b, h } = g;
      g.P([l, 0.3, r, h, r, b]);
    },
  },
  2: {
    w: 0.6,
    draw: (g) => {
      const { l, r, b, h } = g,
        t = h,
        m = 0.52,
        k = g.R(r - l, m - t);
      g.P([l, t + k, l, t, r, t, r, m, l, m, l, b, r, b], [k, k, k, k * 0.5, 0], {
        trim: [term(g, { run: 0, k, f: 0.3 }), 0],
      });
    },
  },
  3: {
    w: 0.6,
    draw: (g) => {
      const { l, r, b, h } = g,
        t = h,
        k = g.R(r - l, (b - t) / 2),
        cut = term(g, { run: 0, k, f: 0.3 });
      g.P([l, t + k, l, t, r, t, r, b, l, b, l, b - k], k, { trim: [cut, cut] });
      g.L([l + 0.12, 0.5], [r, 0.5]);
    },
  },
  4: {
    w: 0.62,
    draw: (g) => {
      const { l, r, b, h } = g,
        x4 = r - 0.12,
        y = 0.7;
      g.P([x4, b, x4, h, l, y, r, y]);
    },
  },
  5: {
    w: 0.6,
    draw: (g) => {
      const { l, r, b, h } = g,
        m = 0.47,
        k = g.R(r - l, b - m);
      g.P([r, h, l, h, l, m, r, m, r, b, l, b, l, b - k], [0, 0, k, k, k], {
        trim: [0, term(g, { run: 0, k, f: 0.3 })],
      });
    },
  },
  6: {
    w: 0.6,
    draw: (g) => {
      const { l, r, b, h } = g,
        t = h,
        m = 0.47,
        kt = g.R(r - l, b - t),
        k = g.R(r - l, b - m);
      g.P([r, t + kt, r, t, l, t, l, b, r, b, r, m, l, m], [kt, kt, k, k, k], {
        trim: [term(g, { run: 0, k: kt, f: 0.4 }), 0],
      });
    },
  },
  7: {
    w: 0.58,
    sb: [0, -0.03],
    draw: (g) => {
      const { l, r, h, cx } = g;
      g.P([l, h, r, h, cx - 0.08, 1], 0, { ext: 2 });
    },
  },
  8: {
    w: 0.6,
    draw: (g) => {
      const { l, r, b, h } = g,
        m = 0.47,
        i = 0.03;
      g.P([l + i, h, r - i, h, r - i, m, l + i, m], g.R(r - l - 2 * i, m - h), { closed: true });
      g.P([l, m, r, m, r, b, l, b], g.R(r - l, b - m), { closed: true });
    },
  },
  9: {
    w: 0.6,
    draw: (g) => {
      const { l, r, b, h } = g,
        t = h,
        m = 0.53,
        kb = g.R(r - l, b - t),
        k = g.R(r - l, m - t);
      g.P([l, b - kb, l, b, r, b, r, t, l, t, l, m, r, m], [kb, kb, k, k, k], {
        trim: [term(g, { run: 0, k: kb, f: 0.4 }), 0],
      });
    },
  },
};

export const MARKS: Record<string, Glyph> = {
  ' ': {
    w: 0.3,
    fixed: true,
    draw: () => {
      // (a space draws nothing)
    },
  },
  '-': {
    w: 0.34,
    draw: (g) => {
      g.L([g.l, 0.6], [g.r, 0.6]);
    },
  },
  '/': {
    w: 0.42,
    sb: [-0.03, -0.03],
    draw: (g) => {
      const hx = g.hx(g.W, 1);
      g.L([hx, 1], [g.W - hx, 0], 3);
    },
  },
  '.': {
    w: 0,
    draw: (g) => {
      g.dot(g.h, 1 - g.h);
    },
  },
  ':': {
    w: 0,
    draw: (g) => {
      g.dot(g.h, 1 - g.h);
      g.dot(g.h, g.x0 + g.h);
    },
  },
  '·': {
    w: 0,
    draw: (g) => {
      g.dot(g.h, 0.58);
    },
  },
  '+': {
    w: 0.5,
    draw: (g) => {
      const { l, r, cx } = g,
        a = (r - l) / 2;
      g.L([l, 0.6], [r, 0.6]);
      g.L([cx, 0.6 - a], [cx, 0.6 + a]);
    },
  },
  '×': {
    w: 0.46,
    draw: (g) => {
      const { l, r } = g,
        y0 = 0.6 - (r - l) / 2,
        y1 = 0.6 + (r - l) / 2;
      g.L([l, y0], [r, y1]);
      g.L([r, y0], [l, y1]);
    },
  },
};
