// The paint kit of the outside's textures: a surface painted on two canvases at once (colour and height), shapes that tile across the
// edges, grain and soft stains. A map is kept as raw sRGB (`rawSrgb`): its material decodes it (`DECODE_SRGB`).
import { CanvasTexture, NoColorSpace, RepeatWrapping } from 'three';
import type * as threeTypes from 'three';
import { rawSrgb } from '@/core/render/three/artlod';
import { bakedTex } from '@/core/render/three/baked';
import { anisotropy, shareTex } from '@/core/render/three/geometry';
import { rng } from './plan';

type Ctx = CanvasRenderingContext2D;
type Rgb = readonly [number, number, number];

/** A picture's size in pixels. */
export interface Size {
  w: number;
  h: number;
}

/** A painted surface: its map, its normal map, and the size one repeat covers (m). */
export interface Surface {
  map: threeTypes.Texture | null;
  normal: threeTypes.Texture | null;
  metres: readonly [number, number];
}

/** What a surface is painted at: the baked name, the canvas size, the metres one repeat covers and the normal map's slope. */
export interface SurfaceSpec {
  name: string;
  size: Size;
  metres: readonly [number, number];
  bump: number;
}

function canvas({ w, h }: Size): [HTMLCanvasElement, Ctx] | null {
  if (typeof document === 'undefined') {
    return null;
  }
  const cv = document.createElement('canvas');
  [cv.width, cv.height] = [w, h];
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  return ctx ? [cv, ctx] : null;
}

/** A repeating texture of a canvas, a uv in metres divided by `metres`. `colour`: raw sRGB (decoded by its material); else linear data (a normal map). */
function tex(
  cv: HTMLCanvasElement,
  metres: readonly [number, number],
  { colour }: { colour: boolean },
): threeTypes.Texture {
  return dress(colour ? rawSrgb(cv) : new CanvasTexture(cv), metres);
}

/** The repeat by the metre, the filtering and no colour space, on a painted or a baked texture. */
function dress(t: threeTypes.Texture, metres: readonly [number, number]): threeTypes.Texture {
  t.colorSpace = NoColorSpace;
  t.wrapS = RepeatWrapping;
  t.wrapT = RepeatWrapping;
  t.repeat.set(1 / metres[0], 1 / metres[1]);
  t.anisotropy = anisotropy();
  return shareTex(t);
}

/** The normal map of a height picture (white is high), its slopes scaled by `k`. It wraps at the edges, as the picture tiles. */
function normalOf(height: Ctx, k: number): HTMLCanvasElement {
  const w = height.canvas.width,
    H = height.canvas.height,
    src = height.getImageData(0, 0, w, H).data;
  const out = document.createElement('canvas');
  [out.width, out.height] = [w, H];
  const c = out.getContext('2d');
  if (!c) {
    return out;
  }
  const img = c.createImageData(w, H),
    d = img.data;
  const at = (x: number, y: number) => (src[(((y + H) % H) * w + ((x + w) % w)) * 4] ?? 0) / 255;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < w; x++) {
      // the picture's y runs down, a texture's v up: a rise toward the picture's bottom tilts the normal toward -v
      const dx = (at(x + 1, y) - at(x - 1, y)) * k,
        dy = (at(x, y + 1) - at(x, y - 1)) * k,
        l = Math.hypot(dx, dy, 1),
        i = (y * w + x) * 4;
      d[i] = ((-dx / l) * 0.5 + 0.5) * 255;
      d[i + 1] = ((dy / l) * 0.5 + 0.5) * 255;
      d[i + 2] = (0.5 / l + 0.5) * 255;
      d[i + 3] = 255;
    }
  }
  c.putImageData(img, 0, 0);
  return out;
}

/** A surface painted on two canvases at once: the colour and the height. */
export function surface(
  { name, size, metres, bump }: SurfaceSpec,
  draw: (c: Ctx, hc: Ctx, size: Size) => void,
): Surface {
  // the baked pair (`city-<name>` and `city-<name>-n` in `public/tex/`) stands for the canvases; the colour stays raw sRGB, as the canvas map
  const bm = bakedTex(`city-${name}`),
    bn = bakedTex(`city-${name}-n`);
  if (bm && bn) {
    return { map: dress(bm, metres), normal: dress(bn, metres), metres };
  }
  const a = canvas(size),
    b = canvas(size);
  if (!a || !b) {
    return { map: null, normal: null, metres };
  }
  draw(a[1], b[1], size);
  return {
    map: tex(a[0], metres, { colour: true }),
    normal: tex(normalOf(b[1], bump), metres, { colour: false }),
    metres,
  };
}

/** Draw at (x, y), and again across each edge the shape (radius `r`) crosses, so the picture tiles. */
function wrapped(
  { w, h }: Size,
  { x, y, r }: { x: number; y: number; r: number },
  draw: (x: number, y: number) => void,
): void {
  for (const dx of [-w, 0, w]) {
    for (const dy of [-h, 0, h]) {
      const px = x + dx,
        py = y + dy;
      if (px + r < 0 || px - r > w || py + r < 0 || py - r > h) {
        continue;
      }
      draw(px, py);
    }
  }
}

export const rgb = (c: Rgb, k = 1, a = 1): string =>
  `rgba(${Math.round(c[0] * k)},${Math.round(c[1] * k)},${Math.round(c[2] * k)},${a})`;

/** Fine grain: each pixel's lightness moved by up to ±k (0..1). */
export function grain(c: Ctx, { w, h }: Size, { k, seed }: { k: number; seed: number }): void {
  const img = c.getImageData(0, 0, w, h),
    d = img.data,
    r = rng(seed);
  for (let i = 0; i < d.length; i += 4) {
    const n = (r() - 0.5) * 2 * k * 255;
    for (const j of [i, i + 1, i + 2]) {
      d[j] = (d[j] ?? 0) + n;
    }
  }
  c.putImageData(img, 0, 0);
}

/** `n` stains of radius within `rad`, placed by `r`, each of the colour and alpha `col` picks. */
export interface Stains {
  r: () => number;
  n: number;
  rad: readonly [number, number];
  col: (r: () => number) => [Rgb, number];
}

/** Soft round stains, each a colour fading out to its edge. */
export function stains(c: Ctx, size: Size, { r, n, rad, col }: Stains): void {
  for (let i = 0; i < n; i++) {
    const x = r() * size.w,
      y = r() * size.h,
      s = rad[0] + r() * (rad[1] - rad[0]),
      [cc, a] = col(r);
    wrapped(size, { x, y, r: s }, (px, py) => {
      const g = c.createRadialGradient(px, py, 0, px, py, s);
      g.addColorStop(0, rgb(cc, 1, a));
      g.addColorStop(1, rgb(cc, 1, 0));
      c.fillStyle = g;
      c.fillRect(px - s, py - s, s * 2, s * 2);
    });
  }
}
