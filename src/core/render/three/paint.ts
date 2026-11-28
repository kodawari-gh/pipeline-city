// The painted canvas textures: their filtering, their painters and the shared (cached) ones. `geometry.ts` re-exports them.
import { CanvasTexture, RepeatWrapping, SRGBColorSpace, Texture } from 'three';
import type * as threeTypes from 'three';
import { sheetCut } from '@/core/render/three/detail';

let level = 8;

/** The anisotropic filtering of every painted or baked texture (the graphics settings; a new texture takes it, `refilter` moves the old ones). */
export const anisotropy = (): number => level;

/** A painted or a baked picture, by three's own flags (a baked map is compressed, `baked.ts`). */
const isPicture = (v: unknown): v is Texture =>
  v instanceof Texture && ('isCanvasTexture' in v || 'isCompressedTexture' in v);

/** The painted and baked textures in the materials of one object, if it draws any. */
function picturesOf(o: threeTypes.Object3D): Texture[] {
  const material: unknown = 'material' in o ? o.material : undefined;
  const slots = [material]
    .flat()
    .flatMap((m): unknown[] => (typeof m === 'object' && m !== null ? Object.values(m) : []));
  return slots.filter((v) => isPicture(v));
}

/** A new filtering for every canvas texture under `root`. Each is sent to the GPU again, so this is for a settings change, not for a frame. */
export function refilter(root: threeTypes.Object3D, n: number): void {
  level = n;
  const done = new Set<Texture>();
  root.traverse((o) => {
    for (const t of picturesOf(o)) {
      if (!done.has(t)) {
        done.add(t);
        t.anisotropy = n;
        t.needsUpdate = true;
      }
    }
  });
}

/** The canvas of a painted texture: its size in pixels, and how often it repeats. */
interface Sheet {
  w: number;
  h: number;
  repeat?: [number, number] | undefined;
}

type Painter = (c: CanvasRenderingContext2D, w: number, h: number) => void;

/** A texture painted on a canvas, or null where no canvas exists (the tests run without a DOM). */
export function paint({ w, h, repeat }: Sheet, draw: Painter): threeTypes.Texture | null {
  if (typeof document === 'undefined') {
    return null;
  }
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const c = cv.getContext('2d');
  if (!c) {
    throw new Error('paint: the canvas gives no 2d context');
  }
  draw(c, w, h);
  const t = new CanvasTexture(cv);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = anisotropy();
  if (repeat) {
    t.wrapS = RepeatWrapping;
    t.wrapT = RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  return t;
}

/** `paint` at the picture's detail: a big sheet is half its size per side at Low (`sheetCut`). The painter keeps its own `w` by `h` coordinates. */
export function paintLow(sheet: Sheet, draw: Painter): threeTypes.Texture | null {
  const { w, h, repeat } = sheet;
  const k = sheetCut(w, h);
  return k < 1
    ? paint({ w: Math.round(w * k), h: Math.round(h * k), repeat }, (c) => {
        c.scale(k, k);
        draw(c, w, h);
      })
    : paint(sheet, draw);
}

/** Textures that outlive the rebuild that made them (the caches): `disposeTree` leaves them alive. */
export const shared = new WeakSet<threeTypes.Texture>();
/** Marks a cached texture as shared (`shareTex(paint(...))`); a null passes through. */
export function shareTex<T extends threeTypes.Texture | null | undefined>(t: T): T {
  if (t) {
    shared.add(t);
  }
  return t;
}

/** A soft dark blob: the baked contact shadow under a thing that stands on a surface. */
let blobTex: threeTypes.Texture | null = null;
export function shadowBlob(): threeTypes.Texture | null {
  return (blobTex ??= shareTex(
    paint({ w: 128, h: 128 }, (c, w, h) => {
      const g = c.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2);
      g.addColorStop(0, 'rgba(20,10,4,0.55)');
      g.addColorStop(0.55, 'rgba(20,10,4,0.28)');
      g.addColorStop(1, 'rgba(20,10,4,0)');
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
    }),
  ));
}
