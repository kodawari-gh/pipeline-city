// The capitals of the wordmark font (type.ts).
import { atCap, bowl, cee, dub, ess, ex, stem, term, vee, zed } from './typeshapes';
import type { Glyph } from './typeglyph';

export const CAPS: Record<string, Glyph> = {
  A: {
    w: 0.74,
    sb: [-0.05, -0.05],
    draw: (g) => {
      const { W, s } = g,
        ft = s * 0.8,
        run = W / 2 - ft / 2,
        hx = g.hx(run, 1);
      g.L([hx, 1], [run + hx, 0], 3);
      g.L([W - hx, 1], [W - run - hx, 0], 3);
      if (g.alt === 'lambda') {
        return;
      }
      const y = 0.68,
        xl = hx + run * (1 - y);
      g.L([xl, y], [W - xl, y]);
    },
  },
  B: {
    w: 0.62,
    draw: (g) => {
      const { l, r, b, h } = g,
        t = h,
        m = 0.47,
        ru = r - 0.04,
        ku = g.R(ru - l, m - t),
        kl = g.R(r - l, b - m);
      g.P([l, t, ru, t, ru, m, l, m], [0, ku, ku, 0], { closed: true });
      g.P([l, m, r, m, r, b, l, b], [0, kl, kl, 0], { closed: true });
    },
  },
  C: { w: 0.64, sb: [0, -0.05], draw: atCap(cee) },
  D: {
    w: 0.66,
    draw: (g) => {
      const { l, r, b, h } = g,
        t = h,
        k = g.R(r - l, b - t),
        ch = (r - l) * 0.3 * Math.max(0, 1 - g.round * 10);
      // a square D cuts its right corners (else it reads as an O)
      if (ch > 0) {
        g.P([l, t, r - ch, t, r, t + ch, r, b - ch, r - ch, b, l, b], 0, { closed: true });
      } else {
        g.P([l, t, r, t, r, b, l, b], [0, k, k, 0], { closed: true });
      }
    },
  },
  E: {
    w: 0.56,
    draw: (g) => {
      const { l, r, b, h } = g;
      g.P([r, h, l, h, l, b, r, b]);
      g.L([l, 0.5], [r - 0.05, 0.5]);
    },
  },
  F: {
    w: 0.54,
    sb: [0, -0.04],
    draw: (g) => {
      const { l, r, h } = g;
      g.P([r, h, l, h, l, 1], 0, { ext: 2 });
      g.L([l, 0.5], [r - 0.06, 0.5]);
    },
  },
  G: {
    w: 0.68,
    draw: (g) => {
      const { l, r, b, h, cx } = g,
        t = h,
        k = g.R(r - l, b - t),
        ym = (t + b) / 2;
      g.P([r, ym, r, t, l, t, l, b, r, b, r, 0.52, cx + 0.02, 0.52], [k, k, k, k, 0], {
        trim: [term(g, { run: ym - t - k, k, f: 0.5 }), 0],
      });
    },
  },
  H: {
    w: 0.66,
    draw: (g) => {
      const { l, r, b, h } = g;
      g.L([l, h], [l, b]);
      g.L([r, h], [r, b]);
      g.L([l, 0.5], [r, 0.5]);
    },
  },
  I: { w: 0, draw: stem },
  J: {
    w: 0.52,
    sb: [-0.03, 0],
    draw: (g) => {
      const { l, r, b, h } = g,
        k = g.R(r - l, b - h);
      g.P([r, h, r, b, l, b, l, Math.min(b - k, 0.68)], [k, k]);
    },
  },
  K: {
    w: 0.64,
    draw: (g) => {
      const { l, W, b, h } = g,
        jy = 0.62,
        hxu = g.hx(W - l - h, jy),
        tx = W - hxu;
      g.L([l, h], [l, b]);
      g.L([l, jy], [tx, 0], 3);
      const ax = l + (tx - l) * 0.4,
        ay = jy * 0.6,
        hxd = g.hx(W - ax, 1 - ay);
      g.L([ax, ay], [W - hxd, 1], 2);
    },
  },
  L: {
    w: 0.5,
    sb: [0, -0.05],
    draw: (g) => {
      const { l, r, b, h } = g;
      g.P([l, h, l, b, r, b]);
    },
  },
  M: {
    w: 0.84,
    draw: (g) => {
      const { l, r, b, h, cx } = g;
      g.P([l, b, l, h, cx, g.alt === 'v' ? b : 0.66, r, h, r, b]);
    },
  },
  N: {
    w: 0.68,
    draw: (g) => {
      const { l, r, b, h } = g;
      g.P([l, b, l, h, r, b, r, h]);
    },
  },
  O: { w: 0.72, draw: atCap(bowl) },
  P: {
    w: 0.62,
    draw: (g) => {
      const { l, r, b, h } = g,
        t = h,
        m = 0.56,
        k = g.R(r - l, m - t);
      g.P([l, b, l, t, r, t, r, m, l, m], [0, k, k]);
    },
  },
  Q: {
    w: 0.72,
    draw: (g) => {
      bowl(g, 0);
      g.L([g.cx + 0.04, 0.66], [g.W, 1.02], 2);
    },
  },
  R: {
    w: 0.64,
    draw: (g) => {
      const { l, r, b, h, W, cx } = g,
        t = h,
        m = 0.54,
        k = g.R(r - l, m - t);
      g.P([l, b, l, t, r, t, r, m, l, m], [0, k, k]);
      if (g.alt === 'straight') {
        g.L([r, m], [r, b]);
      } else {
        g.L([cx - 0.04, m + h * 0.4], [W - g.hx(W - cx, 1 - m), 1], 2);
      }
    },
  },
  S: { w: 0.62, draw: atCap(ess) },
  T: {
    w: 0.6,
    sb: [-0.04, -0.04],
    draw: (g) => {
      const { l, r, b, h, cx } = g;
      g.L([l, h], [r, h]);
      g.L([cx, h], [cx, b]);
    },
  },
  U: {
    w: 0.66,
    draw: (g) => {
      const { l, r, b, h } = g,
        k = g.R(r - l, b - h);
      g.P([l, h, l, b, r, b, r, h], k);
    },
  },
  V: { w: 0.72, sb: [-0.05, -0.05], draw: atCap(vee) },
  W: { w: 1, sb: [-0.04, -0.04], draw: atCap(dub) },
  X: { w: 0.7, sb: [-0.03, -0.03], draw: atCap(ex) },
  Y: {
    w: 0.7,
    sb: [-0.04, -0.04],
    draw: (g) => {
      const { W, b, cx } = g,
        jy = 0.56,
        hx = g.hx(cx, jy);
      g.P([hx, 0, cx, jy, W - hx, 0], 0, { ext: 3 });
      g.L([cx, jy], [cx, b]);
    },
  },
  Z: { w: 0.62, draw: atCap(zed) },
};
