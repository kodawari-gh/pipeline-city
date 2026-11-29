// The outside's painted textures: canvas pictures that repeat by the metre, each painted once and shared (render, paving, asphalt, grass,
// bark), painted with the kit in `texkit.ts`. A height picture painted with the colour gives its normal map, so the low sun rakes over
// the joints. Without a DOM (the tests) each texture is null.
import { grain, rgb, stains, surface } from './texkit';
import type * as texkitTypes from './texkit';
import { rng } from './plan';

export type Surface = texkitTypes.Surface;

const SQUARE = { w: 512, h: 512 };

type Stain = [[number, number, number], number];

/** The worn patches of the asphalt. */
const patch = (q: () => number): Stain => [q() < 0.5 ? [30, 30, 32] : [110, 108, 104], 0.06 + q() * 0.07];

/** The darker and lighter tufts of the grass. */
const tuft = (q: () => number): Stain => [q() < 0.6 ? [96, 120, 52] : [52, 74, 34], 0.15 + q() * 0.15];

/** Render (stucco): near white, so a material's colour tints it, with faint weather stains and grain. */
export function stucco(): Surface {
  return surface({ name: 'stucco', size: SQUARE, metres: [3, 3], bump: 1.4 }, (c, hc, size) => {
    const r = rng(9),
      S = size.w;
    c.fillStyle = '#ecebe6';
    c.fillRect(0, 0, S, S);
    stains(c, size, { r, n: 40, rad: [30, 140], col: (q) => [[118, 112, 100], 0.04 + q() * 0.07] });
    stains(c, size, { r, n: 20, rad: [20, 60], col: (q) => [[255, 255, 250], 0.05 + q() * 0.08] });
    grain(c, size, { k: 0.035, seed: 10 });
    hc.fillStyle = '#808080';
    hc.fillRect(0, 0, S, S);
    stains(hc, size, { r, n: 60, rad: [6, 26], col: (q) => [q() < 0.5 ? [40, 40, 40] : [220, 220, 220], 0.25] });
    grain(hc, size, { k: 0.35, seed: 11 });
  });
}

/** Paving slabs of 60 cm in a square grid, each its own shade, with dark joints and a few stains. */
export function paving(): Surface {
  return surface({ name: 'paving', size: SQUARE, metres: [1.8, 1.8], bump: 2.5 }, (c, hc, size) => {
    const r = rng(17),
      S = size.w,
      n = 3,
      s = S / n,
      j = 3;
    c.fillStyle = '#5c5a55';
    c.fillRect(0, 0, S, S);
    hc.fillStyle = '#303030';
    hc.fillRect(0, 0, S, S);
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const v = 0.86 + r() * 0.2,
          hv = 200 + r() * 30;
        c.fillStyle = rgb([176 * v, 170 * v, 158 * v]);
        c.fillRect(x * s + j / 2, y * s + j / 2, s - j, s - j);
        hc.fillStyle = rgb([hv, hv, hv]);
        hc.fillRect(x * s + j / 2, y * s + j / 2, s - j, s - j);
      }
    }
    stains(c, size, { r, n: 26, rad: [4, 18], col: (q) => [[40, 38, 35], 0.15 + q() * 0.3] });
    stains(c, size, { r, n: 10, rad: [40, 120], col: (q) => [[90, 86, 78], 0.06 + q() * 0.08] });
    grain(c, size, { k: 0.06, seed: 18 });
    grain(hc, size, { k: 0.1, seed: 19 });
  });
}

/** Asphalt: dark grey aggregate with lighter stones, worn patches and a few cracks. */
export function asphalt(): Surface {
  return surface({ name: 'asphalt', size: SQUARE, metres: [4, 4], bump: 1.6 }, (c, hc, size) => {
    const r = rng(21),
      S = size.w;
    c.fillStyle = '#4a4a4c';
    c.fillRect(0, 0, S, S);
    hc.fillStyle = '#707070';
    hc.fillRect(0, 0, S, S);
    stains(c, size, { r, n: 24, rad: [40, 160], col: patch });
    for (let i = 0; i < 9000; i++) {
      const x = r() * S,
        y = r() * S,
        z = 0.6 + r() * 1.8,
        l = r();
      c.fillStyle = l < 0.55 ? `rgba(150,148,142,${0.25 + r() * 0.4})` : `rgba(20,20,22,${0.2 + r() * 0.4})`;
      c.fillRect(x, y, z, z);
      hc.fillStyle = l < 0.55 ? 'rgba(230,230,230,0.6)' : 'rgba(20,20,20,0.6)';
      hc.fillRect(x, y, z, z);
    }
    c.strokeStyle = 'rgba(18,18,18,0.6)';
    hc.strokeStyle = 'rgba(0,0,0,0.9)';
    for (let k = 0; k < 5; k++) {
      let x = r() * S,
        y = r() * S;
      c.beginPath();
      hc.beginPath();
      c.moveTo(x, y);
      hc.moveTo(x, y);
      for (let i = 0; i < 9; i++) {
        x += (r() - 0.5) * 40;
        y += (r() - 0.3) * 30;
        c.lineTo(x, y);
        hc.lineTo(x, y);
      }
      c.lineWidth = 1.4;
      hc.lineWidth = 1.4;
      c.stroke();
      hc.stroke();
    }
    grain(c, size, { k: 0.05, seed: 22 });
  });
}

/** Mown grass: short blades in mixed greens, a few yellower. */
export function grass(): Surface {
  return surface({ name: 'grass', size: SQUARE, metres: [3, 3], bump: 2 }, (c, hc, size) => {
    const r = rng(25),
      S = size.w;
    c.fillStyle = '#4a6a2e';
    c.fillRect(0, 0, S, S);
    hc.fillStyle = '#606060';
    hc.fillRect(0, 0, S, S);
    stains(c, size, { r, n: 30, rad: [30, 120], col: tuft });
    c.lineWidth = 1.3;
    hc.lineWidth = 1.3;
    for (let i = 0; i < 14_000; i++) {
      const x = r() * S,
        y = r() * S,
        a = (r() - 0.5) * 1.2,
        l = 3 + r() * 6,
        v = 0.7 + r() * 0.6,
        dry = r() < 0.08;
      c.strokeStyle = dry ? rgb([150 * v, 150 * v, 80 * v], 1, 0.8) : rgb([70 * v, 108 * v, 42 * v], 1, 0.8);
      hc.strokeStyle = `rgba(${Math.round(150 + r() * 100)},0,0,0.6)`;
      for (const cc of [c, hc]) {
        cc.beginPath();
        cc.moveTo(x, y);
        cc.lineTo(x + Math.sin(a) * l, y - Math.cos(a) * l);
        cc.stroke();
      }
    }
  });
}

/** Furrowed bark (u along the trunk, v round it): grey-brown ridges and dark cracks, a few lichen patches. */
export function bark(): Surface {
  const spec = { name: 'bark', size: { w: 512, h: 256 }, metres: [2.4, 1.2] as const, bump: 4 };
  return surface(spec, (c, hc, size) => {
    const r = rng(29),
      { w: W, h: H } = size;
    c.fillStyle = '#5a4f45';
    c.fillRect(0, 0, W, H);
    hc.fillStyle = '#909090';
    hc.fillRect(0, 0, W, H);
    for (let i = 0; i < 260; i++) {
      let x = r() * W,
        y = r() * H;
      const len = 40 + r() * 160,
        dark = r() < 0.55;
      c.strokeStyle = dark ? 'rgba(30,24,20,0.7)' : 'rgba(140,128,112,0.5)';
      hc.strokeStyle = dark ? 'rgba(0,0,0,0.8)' : 'rgba(255,255,255,0.5)';
      const lineWidth = dark ? 1.5 + r() * 2.5 : 2 + r() * 3;
      c.lineWidth = lineWidth;
      hc.lineWidth = lineWidth;
      c.beginPath();
      hc.beginPath();
      c.moveTo(x, y);
      hc.moveTo(x, y);
      for (let s = 0; s < len; s += 12) {
        x += 12;
        y += (r() - 0.5) * 5;
        c.lineTo(x, y);
        hc.lineTo(x, y);
      }
      c.stroke();
      hc.stroke();
    }
    stains(c, size, { r, n: 14, rad: [8, 30], col: (q) => [[150, 160, 120], 0.2 + q() * 0.2] });
    grain(c, size, { k: 0.06, seed: 30 });
  });
}
