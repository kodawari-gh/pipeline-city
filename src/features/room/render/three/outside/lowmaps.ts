// The Low city's facade (`lowfacade.ts`): its day map, built once, in JS, so it exists without a canvas.
import {
  ClampToEdgeWrapping,
  DataTexture,
  DataUtils,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  NoColorSpace,
  RGBAFormat,
} from 'three';
import { CELL, CELLS, COLS, EDGE, LOW_ANISO, ROWS, SIZE, WIN } from './lowconsts';
import { rng } from './plangrid';

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export interface LowFacadeMaps {
  day: DataTexture;
}

/** A linear RGBA half-float texture: no colour conversion, filtered with mipmaps. */
function atlas(data: Float32Array): DataTexture {
  const half = new Uint16Array(data.length);
  for (const [i, v] of data.entries()) {
    half[i] = DataUtils.toHalfFloat(v);
  }
  const t = new DataTexture(half, SIZE, SIZE, RGBAFormat, HalfFloatType);
  t.colorSpace = NoColorSpace;
  t.wrapS = ClampToEdgeWrapping;
  t.wrapT = ClampToEdgeWrapping;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = true;
  // a wall seen at a grazing angle squashes its bays along one axis: anisotropic taps keep its windows from smearing into one band
  t.anisotropy = LOW_ANISO;
  t.needsUpdate = true;
  return t;
}

/** A texel's colour and its glass mask. */
type Texel = readonly [r: number, g: number, b: number, glass: number];

const grey = (v: number): Texel => [v, v, v, 0];

/** The frame's shade at (u, v): the slab above the window, the sill under it, the reveal beside it. */
function frameShade(u: number, v: number, inW: boolean): number {
  if (inW) {
    return 1;
  }
  if (v >= WIN.v1 && v < WIN.v1 + 0.07 && u > WIN.u0 - 0.03 && u < WIN.u1 + 0.03) {
    return 0.6 + 0.4 * smooth(WIN.v1, WIN.v1 + 0.07, v);
  }
  if (v <= WIN.v0 && v > WIN.v0 - 0.06) {
    return 0.92;
  }
  return u > WIN.u0 - 0.04 && u < WIN.u1 + 0.04 && v > WIN.v0 && v < WIN.v1 ? 0.78 : 1;
}

/** A cell's own tones: its frame's and its glass's. */
interface Tone {
  frame: number;
  glassK: number;
}

/** The glass: dark, its upper part mirroring the sky; the reveal's shade inside the edge; mullions and a transom in the frame's tone. */
function glassTexel(u: number, v: number, { frame, glassK }: Tone): Texel {
  const d = Math.min(u - WIN.u0, WIN.u1 - u, v - WIN.v0, WIN.v1 - v);
  const reveal = 0.5 + 0.5 * smooth(0, 0.07, d);
  const cw = (WIN.u1 - WIN.u0) / COLS,
    ch = (WIN.v1 - WIN.v0) / ROWS;
  const onMullion = [1, 2].some((k) => Math.abs(u - (WIN.u0 + k * cw)) < 0.012);
  const onTransom = Math.abs(v - (WIN.v0 + ch)) < 0.015;
  if (onMullion || onTransom) {
    return grey(frame * 0.7);
  }
  const sky = smooth(0.5, 1, v) * 1.2;
  return [
    0.06 * glassK * (1 + sky) * reveal,
    0.07 * glassK * (1 + sky) * reveal,
    0.085 * glassK * (1 + sky) * reveal,
    1,
  ];
}

/** Pixel (x, y) of a cell: the frame's tone, the glass's tone. */
function cellTexel(x: number, y: number, tone: Tone): Texel {
  const { frame } = tone,
    u = (x + 0.5) / CELL,
    v = (y + 0.5) / CELL;
  const edge = x < EDGE || y < EDGE || x >= CELL - EDGE || y >= CELL - EDGE;
  const inW = u > WIN.u0 && u < WIN.u1 && v > WIN.v0 && v < WIN.v1;
  // the frame: the wall's own colour, shaded by the slab above the window and the reveal beside it, lighter on the sill
  const lit = frame * frameShade(u, v, inW);
  const texel = inW ? glassTexel(u, v, tone) : grey(lit);
  // (a cell's edge keeps the glass's mask of what it covers)
  return edge ? [frame, frame, frame, texel[3]] : texel;
}

function paintCell(day: Float32Array, cx: number, cy: number): void {
  const rand = rng(cy * CELLS + cx + 1);
  // this cell's frame tone and its glass
  const tone: Tone = { frame: 0.8 + 0.08 * rand(), glassK: 0.85 + 0.3 * rand() };
  for (let y = 0; y < CELL; y++) {
    for (let x = 0; x < CELL; x++) {
      const o = ((cy * CELL + y) * SIZE + (cx * CELL + x)) * 4;
      // the alpha is the glass's mask (not sampled as opacity): the shader tints the glass by its building's tint, and lights it at night
      day.set(cellTexel(x, y, tone), o);
    }
  }
}

function bakeFacadeMaps(): LowFacadeMaps {
  const day = new Float32Array(SIZE * SIZE * 4);
  for (let cy = 0; cy < CELLS; cy++) {
    for (let cx = 0; cx < CELLS; cx++) {
      paintCell(day, cx, cy);
    }
  }
  return { day: atlas(day) };
}

/** The day atlas, baked once and shared. */
let baked: LowFacadeMaps | null = null;
export function lowFacadeMaps(): LowFacadeMaps {
  baked ??= bakeFacadeMaps();
  return baked;
}
