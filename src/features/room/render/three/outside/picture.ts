// The city's picture (`view.ts`): its supersampled target, and the camera outside that draws it.
import { HalfFloatType, Vector3, WebGLRenderTarget } from 'three';
import type * as threeTypes from 'three';
import { toOutside, M } from './plan';
import type { Crop } from './windowbox';

/** The picture's size in its target, its pixels per screen pixel each way, and its samples. */
export interface PictureSize {
  rw: number;
  rh: number;
  ss: number;
  ms: number;
}

export class CityPicture {
  target: WebGLRenderTarget | null = null;
  private ss = 1;

  /**
   * The target for a picture of this size: within one scale it only grows, so a flight does not make a new one each frame; a change of scale
   * (the `flat` toggle) takes the size it needs, and frees the old.
   */
  fit({ rw, rh, ss, ms }: PictureSize): WebGLRenderTarget {
    const t = this.target;
    if (t && this.ss === ss && t.width >= rw && t.height >= rh && t.samples === ms) {
      return t;
    }
    const same = t && this.ss === ss ? t : null;
    const w = same ? Math.max(rw, same.width) : rw,
      h = same ? Math.max(rh, same.height) : rh;
    t?.dispose();
    const next = new WebGLRenderTarget(w, h, { type: HalfFloatType, samples: ms });
    this.target = next;
    this.ss = ss;
    return next;
  }

  dispose(): void {
    this.target?.dispose();
  }
}

export interface Aim {
  /** The room's camera. */
  camera: threeTypes.PerspectiveCamera;
  /** The window's nearest corner from it (room units). */
  nearest: number;
  fw: number;
  fh: number;
  crop: Crop;
  size: PictureSize;
}

/** The camera outside: the room camera's place in metres, its turn, its lens, cropped to the box. */
export function aimCamera(c: threeTypes.PerspectiveCamera, { camera, nearest, fw, fh, crop, size }: Aim): void {
  const wp = camera.getWorldPosition(new Vector3()),
    { rw, rh, ss } = size;
  c.position.set(...toOutside(wp.x, wp.y, wp.z));
  camera.getWorldQuaternion(c.quaternion);
  c.fov = camera.fov;
  c.aspect = camera.aspect;
  c.zoom = camera.zoom;
  c.near = Math.min(100, Math.max(0.03, (nearest / M) * 0.95));
  c.far = 20_000;
  c.setViewOffset(fw * ss, fh * ss, crop.rx * ss, crop.ry * ss, rw, rh);
  c.updateMatrixWorld();
}
