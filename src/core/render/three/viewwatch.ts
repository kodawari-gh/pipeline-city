// How far the camera moved the picture since the last drawn frame (`ondemand.ts`, which gives it to its callers).
import { Matrix4, Vector4 } from 'three';
import type * as threeTypes from 'three';

const GRID = [-1, 0, 1];

/** How far, in device pixels, the camera moved the picture since the last drawn frame: a 3x3 screen grid at two depths, reprojected. */
export class ViewWatch {
  private readonly vp = new Matrix4();
  private readonly inv = new Matrix4();
  private readonly m = new Matrix4();
  private readonly c = new Vector4();
  private p10 = 0;
  private p14 = 0;
  private w = 0;
  private h = 0;
  private has = false;

  /** The camera of the frame just drawn. */
  mark(camera: threeTypes.Camera, w: number, h: number): void {
    camera.updateMatrixWorld();
    this.vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.inv.copy(this.vp).invert();
    const e = camera.projectionMatrix.elements;
    ({ 10: this.p10, 14: this.p14 } = e);
    this.w = w;
    this.h = h;
    this.has = true;
  }

  /** The largest screen move, in device pixels, of a point at view depth `near` or `far` (Infinity with no mark or a new size). */
  // oxlint-disable-next-line eslint/max-params -- runs every frame in the view loops: scalar arguments allocate no object per frame
  shift(camera: threeTypes.Camera, w: number, h: number, near: number, far: number): number {
    if (!this.has || w !== this.w || h !== this.h) {
      return Infinity;
    }
    camera.updateMatrixWorld();
    this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(this.inv);
    let most = 0;
    for (const d of [near, far]) {
      // the NDC depth of view depth d under the last projection
      const z = -this.p10 + this.p14 / d;
      for (const nx of GRID) {
        for (const ny of GRID) {
          const c = this.c.set(nx, ny, z, 1).applyMatrix4(this.m);
          if (c.w <= 1e-9) {
            return Infinity;
          }
          most = Math.max(most, (Math.abs(c.x / c.w - nx) * w) / 2, (Math.abs(c.y / c.w - ny) * h) / 2);
        }
      }
    }
    return most;
  }
}
