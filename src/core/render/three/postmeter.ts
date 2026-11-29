// The light meter: a small grid of the scene's mean log luminance, read back from the GPU with no wait (`Post.meter`).
import { FloatType, ShaderMaterial, WebGLRenderTarget } from 'three';
import type * as threeTypes from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

/** The light meter's grid (`Post.meter`): each cell the mean log luminance of its block of the scene, from 8 x 8 taps. */
const METER_W = 16,
  METER_H = 9;
const METER = {
  name: 'Meter',
  uniforms: { tDiffuse: { value: null } },
  vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    varying vec2 vUv;
    void main() {
      vec2 cell = vec2(${(1 / METER_W).toFixed(6)}, ${(1 / METER_H).toFixed(6)}), o = vUv - 0.5 * cell;
      float s = 0.0;
      for (int j = 0; j < 8; j++) for (int i = 0; i < 8; i++) {
        vec3 c = texture2D(tDiffuse, o + (vec2(float(i), float(j)) + 0.5) / 8.0 * cell).rgb;
        s += log(max(dot(c, vec3(0.2126, 0.7152, 0.0722)), 1e-5));
      }
      gl_FragColor = vec4(s / 64.0, 0.0, 0.0, 1.0);
    }`,
};

/** The meter's reading from its grid (`cells`: RGBA floats, the mean log luminance in red): the mean weighted to the picture's middle, as a luminance. */
export function meterMean(cells: ArrayLike<number>, w: number, h: number): number {
  let s = 0,
    sum = 0;
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const dx = (i + 0.5) / w - 0.5,
        dy = (j + 0.5) / h - 0.5,
        k = Math.exp(-(dx * dx + dy * dy) / 0.08);
      s += k * (cells[4 * (i + w * j)] ?? Number.NaN);
      sum += k;
    }
  }
  return Math.exp(s / sum);
}

/**
 * Meters a picture on the GPU. Every fourth call of `measure` starts a reading; the GPU gives it back a frame or more later (a pixel buffer and
 * a fence: a read at once would hold the frame until the GPU has drawn it all).
 */
export class LightMeter {
  /** The picture the grid draws (the meter's only uniform). */
  private readonly source: { value: threeTypes.Texture | null } = { value: null };
  private readonly target = new WebGLRenderTarget(METER_W, METER_H, { type: FloatType, depthBuffer: false });
  private readonly material = new ShaderMaterial({ ...METER, uniforms: { tDiffuse: this.source } });
  readonly quad = new FullScreenQuad(this.material);
  private readonly cells = new Float32Array(METER_W * METER_H * 4);
  private frame = 0;
  private busy = false;
  private reading: number | null = null;
  private gone = false;

  /** Starts a reading of `picture` on every fourth call, and gives the reading that came (`take`). */
  measure(r: threeTypes.WebGLRenderer, picture: threeTypes.Texture): number | null {
    if (!(++this.frame % 4) && !this.busy && !this.gone && r.extensions.has('EXT_color_buffer_float')) {
      this.start(r, picture);
    }
    return this.take();
  }

  /** The reading that came since the last call, if any. */
  take(): number | null {
    const v = this.reading;
    this.reading = null;
    return v;
  }

  dispose(): void {
    this.gone = true; // (a reading on its way is dropped)
    this.target.dispose();
    this.material.dispose();
    this.quad.dispose();
  }

  private start(r: threeTypes.WebGLRenderer, picture: threeTypes.Texture): void {
    const was = r.getRenderTarget();
    this.source.value = picture;
    r.setRenderTarget(this.target);
    this.quad.render(r);
    r.setRenderTarget(was);
    this.busy = true;
    void this.read(r);
  }

  /** Waits for the grid's cells and keeps their reading. A read that fails gives none. */
  private async read(r: threeTypes.WebGLRenderer): Promise<void> {
    try {
      await r.readRenderTargetPixelsAsync(this.target, 0, 0, METER_W, METER_H, this.cells);
      if (!this.gone) {
        this.reading = meterMean(this.cells, METER_W, METER_H);
      }
    } catch {
      // (a later call starts a new reading)
    } finally {
      this.busy = false;
    }
  }
}
