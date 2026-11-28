// How the camera sees a live face (chips3d.ts): the view and zoom on its plane, the crop of it to draw, its density.
import { Matrix4, Vector3 } from 'three';
import type * as threeTypes from 'three';
import { screenPx } from '@/core/render/three/artlod';
import type * as artlodTypes from '@/core/render/three/artlod';
import type { LodRect } from '@/core/render/lod/lod';

/** The finest density a live layer is drawn at (pixels per unit: the dies' finest baked level), its widest side (pixels), its least gap between two drawings (ms). */
const MAX_PX = 10,
  MAX_SIDE = 2048,
  FRAME_MS = 33;
/** The live faces at each level of the graphics settings: the least gap between two drawings (ms) and the finest density. Level 2 is the tuned look. */
export const LIVE_LEVELS = [
  { ms: FRAME_MS * 2, px: MAX_PX / 2 },
  { ms: FRAME_MS, px: MAX_PX / 2 },
  { ms: FRAME_MS, px: MAX_PX },
  { ms: FRAME_MS / 2, px: MAX_PX },
] as const;
const CORNERS = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
  [0, 0],
] as const;
const O = new Vector3(),
  D = new Vector3(),
  INV = new Matrix4();

/** The camera and the height of its picture (pixels). */
export interface Eye {
  cam: threeTypes.PerspectiveCamera;
  H: number;
}

/** A plane: its depth `z` in a frame (`inv`: world to that frame; none: the world itself). */
export interface Plane {
  z: number;
  inv?: Matrix4;
}

/** Where the ray through the screen point (`nx`, `ny`: -1 to 1) meets the plane: the layout point and the ray's length to it; null when it looks past. */
export function rayOnPlane(
  cam: threeTypes.PerspectiveCamera,
  { nx, ny }: { nx: number; ny: number },
  { z, inv }: Plane,
): { x: number; y: number; far: number } | null {
  O.copy(cam.position);
  D.set(nx, ny, 0.5).unproject(cam);
  if (inv) {
    O.applyMatrix4(inv);
    D.applyMatrix4(inv);
  }
  D.sub(O);
  const t = (z - O.z) / D.z;
  if (!(t > 0) || !Number.isFinite(t)) {
    return null;
  }
  return { x: O.x + D.x * t, y: -(O.y + D.y * t), far: D.length() * t };
}

/**
 * Where the camera's view meets the plane: the layout rect between the corners' rays (null when one of them looks past the plane), and the zoom
 * where the centre's ray meets it (screen pixels per unit, `screenPx`).
 */
export function viewOn(
  cam: threeTypes.PerspectiveCamera,
  H: number,
  plane: Plane,
): { rect: LodRect | null; zoom: number } {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity,
    zoom = 0,
    miss = false;
  for (const [nx, ny] of CORNERS) {
    const hit = rayOnPlane(cam, { nx, ny }, plane);
    if (!hit) {
      miss = true;
    } else if (nx === 0 && ny === 0) {
      zoom = screenPx(hit.far, cam.fov, H);
    } else {
      x0 = Math.min(x0, hit.x);
      x1 = Math.max(x1, hit.x);
      y0 = Math.min(y0, hit.y);
      y1 = Math.max(y1, hit.y);
    }
  }
  return { rect: miss ? null : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, zoom };
}

/** World to the frame of `parent`, which is brought up to date first. The matrix is shared: use it before the next call. */
export function frameOf(parent: threeTypes.Object3D): Matrix4 {
  parent.updateWorldMatrix(true, false);
  return INV.copy(parent.matrixWorld).invert();
}

/** The part of a face `r` to draw: the view grown by `margin` of its size each side (a short pan stays covered), inside the face; null when they do not meet. No view: all of it. */
export function liveCrop(r: artlodTypes.Rect, view: LodRect | null, margin = 0.1): artlodTypes.Rect | null {
  if (!view) {
    return r;
  }
  const mx = view.w * margin,
    my = view.h * margin;
  const x0 = Math.max(r.x, view.x - mx),
    y0 = Math.max(r.y, view.y - my),
    x1 = Math.min(r.x + r.w, view.x + view.w + mx),
    y1 = Math.min(r.y + r.h, view.y + view.h + my);
  return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}

/** The density to draw a crop at: the screen's (`need`, pixels per unit), no finer than `max` (`MAX_PX`), no side over `side` pixels (`MAX_SIDE`). */
export const livePx = (crop: artlodTypes.Rect, need: number, { max = MAX_PX, side = MAX_SIDE } = {}): number =>
  Math.min(need, max, side / crop.w, side / crop.h);
