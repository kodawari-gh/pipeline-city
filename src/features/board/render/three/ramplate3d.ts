// A memory stick's spreader plate as one painted picture (docs/render/three.md "memory sticks"): ram3d.ts puts it on the plate's outer face.
import type { Texture } from 'three';
import { paintLow, shareTex } from '@/core/render/three/geometry';
import { sheetCut } from '@/core/render/three/detail';
import { BRAND_FONT, drawLockup, lockupWidth } from '@/core/render/brands';

export interface PlateIn {
  /** The plate's metal (a '#rrggbb'), its length along the stick and the height it reaches over the PCB's bottom edge (units). */
  color: string;
  L: number;
  top: number;
  /** The groove lines (their lower edge's height and ink), the dark band along the top edge (0 for none), and the model printed on the plate ('' for none). */
  lines: readonly { v: number; ink: string }[];
  band: number;
  text: string;
  /** The model's ink. */ textInk: string;
  /** The plate that faces west reads the other way along the stick: its picture is turned over. */
  flip: boolean;
}

/** The picture's size in pixels and its pixels to a unit. */
interface Sheet {
  W: number;
  H: number;
  k: number;
}

const plates = new Map<string, Texture | null>();

/** The brushed streaks: a fixed sequence, so every plate of a tier is the same. */
function streaks(c: CanvasRenderingContext2D, { W, H }: Sheet): void {
  let s = 7;
  const rnd = (): number => {
    s = (s * 16_807) % 2_147_483_647;
    return s / 2_147_483_647;
  };
  for (let i = 0; i < 700; i++) {
    const x = rnd() * W,
      y = rnd() * H,
      w = 160 + rnd() * 700;
    c.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.07)';
    const h = Math.max(1, rnd() * 2);
    c.fillRect(x, y, w, h);
  }
}

/** The groove lines, a lit edge over each, and the dark band along the top edge. */
function grooves(c: CanvasRenderingContext2D, { W, H, k }: Sheet, a: PlateIn): void {
  for (const l of a.lines) {
    const y = H - (l.v + 6) * k;
    c.fillStyle = l.ink;
    c.fillRect(0, y, W, 6 * k);
    c.fillStyle = 'rgba(255,255,255,0.14)';
    c.fillRect(0, y - 1.5, W, 1.5);
  }
  if (a.band > 0) {
    c.fillStyle = '#131518';
    c.fillRect(0, 0, W, a.band * k);
  }
}

/** The maker's lockup with the model. */
function modelName(c: CanvasRenderingContext2D, { W, H, k }: Sheet, a: PlateIn): void {
  const mh = 70 * k,
    bw = 760 * k,
    u0 = 0.3 * a.L * k - bw / 2,
    x0 = a.flip ? W - u0 - bw : u0,
    y = H - 402 * k,
    lw = lockupWidth('kaiju', mh);
  c.save();
  drawLockup(c, 'kaiju', { x: x0, y, h: mh, ink: a.textInk });
  c.fillStyle = a.textInk;
  c.textAlign = 'left';
  c.textBaseline = 'middle';
  c.font = `500 ${Math.round(mh * 0.5)}px ${BRAND_FONT}`;
  const name = a.text.toUpperCase(),
    room = Math.max(1, bw - lw - mh);
  c.fillText(name, x0 + lw + mh * 0.5, y, room);
  c.restore();
}

/**
 * A spreader plate's outer face as one picture: brushed metal (fine streaks along the stick), the groove lines, a dark band under the light bar, and the maker's lockup with the model.
 * Painting them instead of building a mesh for each is how a stick stays a handful of draws.
 */
export function plateFace(a: PlateIn): Texture | null {
  const W = 2048,
    sheet: Sheet = { W, H: Math.round((W * a.top) / a.L), k: W / a.L };
  const lines = a.lines.map((l) => `${l.v}${l.ink}`).join(','),
    cut = sheetCut(W, sheet.H);
  const key = `${a.color}|${a.L}|${a.top}|${lines}|${a.band}|${a.text}|${a.textInk}|${a.flip}|${cut}`;
  const hit = plates.get(key);
  if (hit !== undefined) {
    return hit;
  }
  const t = paintLow({ w: W, h: sheet.H }, (c) => {
    if (a.flip) {
      c.translate(W, 0);
      c.scale(-1, 1);
    }
    c.fillStyle = a.color;
    c.fillRect(0, 0, W, sheet.H);
    streaks(c, sheet);
    grooves(c, sheet, a);
    if (a.text) {
      modelName(c, sheet, a);
    }
  });
  if (t) {
    t.repeat.set(1 / a.L, 1 / a.top);
  }
  plates.set(key, shareTex(t));
  return t;
}
