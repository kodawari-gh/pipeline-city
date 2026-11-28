// The lowercase letters of the wordmark font (type.ts).
import { arch, atX, bowl, cee, dotY, DSC, dub, ess, ex, stem, term, vee, xt, zed } from './typeshapes';
import type { Glyph } from './typeglyph';

export const LOWER: Record<string, Glyph> = {
  a: {
    w: 0.6,
    x: true,
    draw: (g) => {
      bowl(g, g.x0);
      if (g.alt === 'open') {
        return;
      }
      g.L([g.r, xt(g)], [g.r, g.b]);
    },
  },
  b: {
    w: 0.6,
    draw: (g) => {
      stem(g);
      bowl(g, g.x0);
    },
  },
  c: { w: 0.54, x: true, sb: [0, -0.05], draw: atX(cee) },
  d: {
    w: 0.6,
    draw: (g) => {
      g.L([g.r, g.h], [g.r, g.b]);
      bowl(g, g.x0);
    },
  },
  e: {
    w: 0.58,
    x: true,
    draw: (g) => {
      const { l, r, b } = g,
        t = xt(g),
        m = (t + b) / 2 + 0.01,
        k = g.R(r - l, b - t);
      g.P([l, m, r, m, r, t, l, t, l, b, r, b, r, m], [0, k, k, k, k], {
        trim: [0, term(g, { run: b - m - k, k, f: 0.5 })],
      });
    },
  },
  f: {
    w: 0.4,
    sb: [-0.02, -0.05],
    draw: (g) => {
      const { l, r, b, h } = g,
        x = l + 0.07,
        k = g.R(r - x, 0.6) * 0.8;
      g.P([r, h, x, h, x, b], [k]);
      g.L([l, xt(g)], [r - 0.02, xt(g)]);
    },
  },
  g: {
    w: 0.6,
    desc: true,
    x: true,
    draw: (g) => {
      const { l, r, d } = g,
        k = g.R(r - l, g.b - xt(g));
      bowl(g, g.x0);
      g.P([r, xt(g), r, d, l, d], [k]);
    },
  },
  h: {
    w: 0.6,
    draw: (g) => {
      stem(g);
      arch(g, [g.l, g.r], g.x0);
    },
  },
  i: {
    w: 0,
    draw: (g) => {
      g.L([g.l, xt(g)], [g.l, g.b]);
      g.dot(g.l, dotY(g));
    },
  },
  j: {
    w: 0.26,
    desc: true,
    sb: [-0.05, 0],
    draw: (g) => {
      const { l, r, d } = g,
        k = g.R(r - l, 0.5);
      g.P([r, xt(g), r, d, l, d], [k]);
      g.dot(r, dotY(g));
    },
  },
  k: {
    w: 0.56,
    draw: (g) => {
      const { l, W, b, h, x0 } = g,
        jy = x0 + (1 - x0) * 0.64,
        hxu = g.hx(W - l - h, jy - x0),
        tx = W - hxu;
      g.L([l, h], [l, b]);
      g.cut(x0);
      g.L([l, jy], [tx, x0], 3);
      const ax = l + (tx - l) * 0.42,
        ay = jy - (jy - x0) * 0.42,
        hxd = g.hx(W - ax, 1 - ay);
      g.L([ax, ay], [W - hxd, 1], 2);
    },
  },
  l: {
    w: 0,
    draw: (g) => {
      if (g.alt !== 'tail') {
        stem(g);
        return;
      }
      const { l, b, h } = g;
      g.P([l, h, l, b, l + 0.14, b], [g.R(0.28, 0.3)]);
    },
  },
  m: {
    w: 0.9,
    x: true,
    draw: (g) => {
      const { l, r, b, cx } = g;
      g.L([l, xt(g)], [l, b]);
      arch(g, [l, cx], g.x0);
      arch(g, [cx, r], g.x0);
    },
  },
  n: {
    w: 0.6,
    x: true,
    draw: (g) => {
      g.L([g.l, xt(g)], [g.l, g.b]);
      arch(g, [g.l, g.r], g.x0);
    },
  },
  o: { w: 0.62, x: true, draw: atX(bowl) },
  p: {
    w: 0.6,
    desc: true,
    x: true,
    draw: (g) => {
      g.L([g.l, xt(g)], [g.l, g.d]);
      bowl(g, g.x0);
    },
  },
  q: {
    w: 0.6,
    desc: true,
    x: true,
    draw: (g) => {
      g.L([g.r, xt(g)], [g.r, g.d]);
      bowl(g, g.x0);
    },
  },
  r: {
    w: 0.42,
    x: true,
    sb: [0, -0.05],
    draw: (g) => {
      const { l, r, b } = g,
        t = xt(g),
        k = g.R((r - l) * 2, b - t);
      g.L([l, t], [l, b]);
      g.P([l, b, l, t, r, t], [k]);
    },
  },
  s: { w: 0.54, x: true, draw: atX(ess) },
  t: {
    w: 0.42,
    sb: [-0.02, -0.04],
    draw: (g) => {
      const { l, r, b, h } = g,
        x = l + 0.08,
        k = g.R((r - x) * 2, 0.5);
      g.P([x, 0.12 + h, x, b, r, b], [k]);
      g.L([l, xt(g)], [r, xt(g)]);
    },
  },
  u: {
    w: 0.6,
    x: true,
    draw: (g) => {
      const { l, r, b } = g,
        t = xt(g),
        k = g.R(r - l, b - t);
      g.P([l, t, l, b, r, b, r, t], k);
      g.L([r, t], [r, b]);
    },
  },
  v: { w: 0.6, x: true, sb: [-0.04, -0.04], draw: atX(vee) },
  w: { w: 0.86, x: true, sb: [-0.03, -0.03], draw: atX(dub) },
  x: { w: 0.58, x: true, sb: [-0.02, -0.02], draw: atX(ex) },
  y: {
    w: 0.6,
    desc: true,
    x: true,
    sb: [-0.04, -0.04],
    draw: (g) => {
      const { W, l, r, b, d, x0, cx } = g;
      if (g.alt === 'u') {
        const t = xt(g),
          k = g.R(r - l, b - t);
        g.P([l, t, l, b, r, b], [k]);
        g.P([r, t, r, d, l, d], [k]);
        return;
      }
      const hr = g.hx(W - cx, 1 - x0),
        xr = W - hr,
        slope = (cx - xr) / (1 - x0);
      g.L([xr, x0], [xr + slope * (1 + DSC - x0), 1 + DSC], 3);
      const hl = g.hx(cx, 1 - x0);
      g.L([hl, x0], [cx, 1 - g.h], 1);
    },
  },
  z: { w: 0.54, x: true, draw: atX(zed) },
};
