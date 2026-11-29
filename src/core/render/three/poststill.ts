// A still view's refinement (LPC10): more frames of the same picture, each moved by a part of a pixel, mixed into their mean.
import { HalfFloatType, WebGLRenderTarget } from 'three';
import type * as threeTypes from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { copyMaterial } from './postpasses';

/** The frames a still view adds up (`Post.refine`). */
export const REFINE = 16;
const halton = (i: number, b: number): number => {
  let f = 1,
    v = 0;
  for (let n = i; n > 0; n = Math.floor(n / b)) {
    f /= b;
    v += f * (n % b);
  }
  return v;
};
/** The projection's offset, in pixels, of a still view's frame `n`: none for the first (it is the picture on the screen), then a Halton (2, 3) point in the pixel. */
export const jitter = (n: number): [number, number] => (n ? [halton(n, 2) - 0.5, halton(n, 3) - 0.5] : [0, 0]);

/** What the refinement draws with: the chain's renderer, camera and draw (into `to`, mixed in by `weight`). */
export interface StillView {
  renderer: threeTypes.WebGLRenderer;
  camera: threeTypes.PerspectiveCamera;
  draw: (to: WebGLRenderTarget, weight: number) => void;
}

/** The mean of a still view's frames so far, and the quad (with its material) that shows it. */
interface Held {
  target: WebGLRenderTarget;
  material: threeTypes.ShaderMaterial;
  quad: FullScreenQuad;
  source: { value: unknown };
}

function makeHeld(w: number, h: number): Held {
  const { material, source } = copyMaterial();
  return {
    target: new WebGLRenderTarget(w, h, { type: HalfFloatType, depthBuffer: false }),
    material,
    quad: new FullScreenQuad(material),
    source,
  };
}

export class StillMean {
  /** Made at the first frame added. */
  private held: Held | null = null;
  /** The frames in the mean. */
  private frames = 0;

  constructor(private readonly view: StillView) {}

  /** The next frame starts a new mean. */
  restart(): void {
    this.frames = 0;
  }

  setSize(w: number, h: number): void {
    this.held?.target.setSize(w, h);
    this.restart();
  }

  /**
   * Draws one more frame at `size` pixels, the projection moved by a part of a pixel (`jitter`), mixes it into the mean of the frames before it
   * and shows the mean. False: `REFINE` frames are in the mean already, nothing was drawn.
   */
  add(size: { width: number; height: number }): boolean {
    if (this.frames >= REFINE) {
      return false;
    }
    const { renderer: r, camera: cam } = this.view,
      { width, height } = size,
      n = this.frames++,
      [jx, jy] = jitter(n),
      was = r.getRenderTarget();
    this.held ??= makeHeld(width, height);
    const { target, quad, source } = this.held;
    cam.setViewOffset(width, height, jx, jy, width, height);
    this.view.draw(target, 1 / (n + 1));
    cam.clearViewOffset();
    source.value = target.texture;
    r.setRenderTarget(null);
    quad.render(r);
    r.setRenderTarget(was);
    return true;
  }

  dispose(): void {
    this.held?.target.dispose();
    this.held?.material.dispose();
    this.held?.quad.dispose();
  }
}
