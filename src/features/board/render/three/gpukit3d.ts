// What a graphics card's parts share (gpu3d.ts, gpucooler3d.ts, gpuback3d.ts): each tier's finish, the die's place, the power sockets' size and
// places, outlines, prisms and the painted words and stickers.
import { Mesh, Vector2 } from 'three';
import type * as threeTypes from 'three';
import { SEG, extrude, place } from '@/core/render/three/geometry';
import { BRANDS, drawMark } from '@/core/render/brands';
import type * as brandsTypes from '@/core/render/brands';
import { shapeOf, tex } from './casekit3d';
import type * as gpu3dTypes from './gpu3d';
import { MM } from './pcbkit3d';

/** An 8-pin power socket's housing (mm): its length along the card, its height off the PCB, its depth in from the top edge. */
export const SOCKET = { w: 21.2 * MM, h: 9.8 * MM, d: 13 * MM };

/** Where a card's 8-pin sockets stand along it, from the PCB's east end in: one each on the cards that take a lead (`cardPlugs`'s count). */
export function socketsAt(visual: string, f: gpu3dTypes.CardFrame): number[] {
  if (visual === 'gpu-3') {
    return [f.x1 - 14 * MM, f.x1 - 38 * MM];
  }
  return visual === 'gpu-2' ? [f.x1 - 14 * MM] : [];
}

/** A tier's finish: the shroud, the bezels and lips, the backplate, the heat pipes (copper on the entry card), the fans' blades. */
export interface GpuLook {
  shroud: number;
  bezel: number;
  bezelMetal: boolean;
  back: number;
  backMetal: boolean;
  pipe: number;
  blades: number;
  rim: boolean;
  lips: boolean;
}

const ENTRY: GpuLook = {
  shroud: 0x15_17_1b,
  bezel: 0x23_26_2c,
  bezelMetal: false,
  back: 0x15_17_1a,
  backMetal: false,
  pipe: 0xc0_79_3a,
  blades: 9,
  rim: false,
  lips: false,
};

const LOOK: Record<string, GpuLook> = {
  'gpu-1': ENTRY,
  'gpu-2': {
    shroud: 0x26_2a_31,
    bezel: 0x9a_a2_ad,
    bezelMetal: true,
    back: 0x2a_2f_37,
    backMetal: true,
    pipe: 0xc3_ca_d2,
    blades: 11,
    rim: false,
    lips: true,
  },
  'gpu-3': {
    shroud: 0x1a_1d_23,
    bezel: 0xb4_bc_c6,
    bezelMetal: true,
    back: 0x3a_40_49,
    backMetal: true,
    pipe: 0xc3_ca_d2,
    blades: 11,
    rim: true,
    lips: true,
  },
};

export const lookOf = (visual: string): GpuLook => LOOK[visual] ?? ENTRY;

/** Where the die sits on the real card: under the backplate's X bracket and the cooler's base (40 % along the PCB, 50 mm over the slot's line). */
export const gpuDie = (f: gpu3dTypes.CardFrame): { x: number; y: number } => ({
  x: f.x0 + (f.x1 - f.x0) * 0.42,
  y: f.y0 + 50 * MM,
});

/** A layout point as a shape point (y up). */
export const V = (x: number, y: number): Vector2 => new Vector2(x, -y);

/** A circle's outline round a layout point `c`, of radius `c.r`. */
export const circle = (c: { x: number; y: number; r: number }, n = 64): Vector2[] =>
  Array.from({ length: n }, (_, k) => {
    const a = (k / n) * Math.PI * 2;
    return V(c.x + Math.cos(a) * c.r, c.y - Math.sin(a) * c.r);
  });

/** Scale an extruded mesh's uvs (its shape's coordinates) so a texture spans `k` layout units. */
export function uvSpan<T extends Mesh>(o: T, k: number): T {
  const uv = o.geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) / k, uv.getY(i) / k);
  }
  uv.needsUpdate = true;
  return o;
}

/** A prism across x (`span.x0` to `span.x1`) from an outline of `wallPt` points with holes: a port's shell, its mouth through it. */
export function prismX(
  span: { x0: number; x1: number; bevel?: number },
  shape: { outline: Vector2[]; holes: Vector2[][] },
  m: threeTypes.Material,
): Mesh {
  const { x0, x1, bevel = 0 } = span,
    b = Math.max(0, Math.min(bevel, (x1 - x0) / 2.2));
  const g = extrude(shapeOf(shape.outline, shape.holes), {
    depth: x1 - x0 - 2 * b,
    bevelEnabled: b > 0,
    bevelThickness: b,
    bevelSize: b,
    bevelOffset: -b,
    bevelSegments: SEG.bevelFlat,
    curveSegments: SEG.caseCurve,
  });
  g.translate(0, 0, b)
    .rotateY(-Math.PI / 2)
    .translate(x1, 0, 0);
  return place(new Mesh(g, m));
}

/** A word painted for a decal: `ink` letters on a clear ground (cut by alpha), centred. */
export function word(
  key: string,
  s: string,
  look: { w: number; h: number; ink: string; weight?: number },
): ReturnType<typeof tex> {
  const { w, h, ink, weight = 700 } = look;
  return tex(`gpu-word:${key}`, w, h, (c) => {
    c.clearRect(0, 0, w, h);
    c.fillStyle = ink;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `${weight} ${Math.round(h * 0.72)}px "Segoe UI", "DejaVu Sans", sans-serif`;
    if ('letterSpacing' in c) {
      c.letterSpacing = `${Math.round(h * 0.08)}px`;
    }
    c.fillText(s, w / 2, h / 2 + h * 0.03);
  });
}

/** A fan's hub sticker: a dark disc with a thin ring and the card maker's mark (`core/render/brands`), its accent printed. */
export function hubSticker(brand: brandsTypes.BrandId): ReturnType<typeof tex> {
  return tex(`gpu-hub:${brand}`, 256, 256, (c, w, h) => {
    const g = c.createRadialGradient(w * 0.42, h * 0.38, 8, w / 2, h / 2, w / 2);
    g.addColorStop(0, '#30343c');
    g.addColorStop(1, '#15171b');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    c.strokeStyle = '#8a929e';
    c.lineWidth = 5;
    c.beginPath();
    c.arc(w / 2, h / 2, w * 0.42, 0, Math.PI * 2);
    c.stroke();
    const mh = Math.min(w * 0.42, (w * 0.56) / BRANDS[brand].aspect);
    drawMark(c, brand, { x: (w - mh * BRANDS[brand].aspect) / 2, y: (h - mh) / 2, h: mh, ink: '#c9d0da' });
  });
}
