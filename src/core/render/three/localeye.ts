// The eye's local adaptation (the owner's call at T180, 2026-11-06; `src/features/room/light.md`, "The eye"). In a dark room by a bright
// window the eye sees the walls and the sky at once; a camera with one exposure cannot. Like the eye (and a phone's HDR photo), this pass lifts
// the dark parts of the picture and holds back the bright ones, and keeps the detail in each. The light stays real: it changes only how the
// picture is shown. It runs in the scene's light, before the exposure and the tone mapping (`post.ts`), and scales each pixel.
//
// A pixel's log luminance is its base (the broad light round it) plus its detail. The base comes from a bilateral grid: the picture in cells
// of `CELL` pixels, each cell split into bins of one stop, each bin the mean of the cell's pixels of about that brightness, then blurred over
// the cells. A pixel reads the bin of its own brightness, so a dark column against the sky has a dark base, and no halo forms at the edge. The
// base's distance from the eye's middle grey shrinks (to `SHADOW_C` of it below, `HIGH_C` above); the detail stays.
//
// It is the chain's last pass (PERF21): one draw to the screen takes the picture's look (the room's grade, `postchain.ts`), the lift, the tone
// mapping and the screen's colour space (as three's OutputPass). Each was a full-screen pass of its own, into a half-float target; a phone's
// tile GPU writes each such target out to memory and reads it back. The math and its order are as they were; only the half-float steps between are gone.
import {
  ColorManagement,
  ConstantAlphaFactor,
  CustomBlending,
  HalfFloatType,
  LinearFilter,
  NearestFilter,
  NoBlending,
  OneMinusConstantAlphaFactor,
  RawShaderMaterial,
  ShaderMaterial,
  SRGBTransfer,
  WebGLRenderTarget,
} from 'three';
import type * as threeTypes from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import {
  BINS,
  BLUR_FRAG,
  CELL,
  DOWN,
  FINISH_VERT,
  GRID_FRAG,
  SAME,
  TONE,
  VERT,
  downFrag,
  finishFrag,
} from './eyeshaders';
import type * as eyeshaderTypes from './eyeshaders';

export { BINS } from './eyeshaders';
export type { Look } from './eyeshaders';

/**
 * The base's distance from middle grey keeps this share below it (the dark is lifted) and above it (the bright is held back). Above it by
 * day: the bright glass held back; at night the eye keeps more of it (`LocalEye.high`).
 */
export const SHADOW_C = 0.18,
  HIGH_C = 0.4;
/** At most this many stops up or down. */
export const MAX_UP = 9,
  MAX_DOWN = 3;
/** The scene's luminance that shows as middle grey at an exposure of 1 (ACES: 0.18 out at 0.22 in, after its own 1 / 0.6). */
export const MID = 0.13;

/** The grid's cells across and down for a picture `w` x `h` pixels. */
export const gridSize = (w: number, h: number): [number, number] => [
  Math.max(1, Math.ceil(w / CELL)),
  Math.max(1, Math.ceil(h / CELL)),
];

/**
 * The stops a pixel whose base is `base` (log2 luminance) is lifted (or lowered, below 0) at exposure `exposure`, the eye adapted to `key`
 * (`LocalEye.key`) and keeping `high` of the bright (`LocalEye.high`): the shader's own sum.
 */
export function lift(base: number, exposure: number, { key = MID, high = HIGH_C } = {}): number {
  const d = base - Math.log2(key / exposure);
  return Math.min(MAX_UP, Math.max(-MAX_DOWN, -d * (1 - (d < 0 ? SHADOW_C : high))));
}

const target = (w: number, h: number, filter: typeof LinearFilter | typeof NearestFilter) =>
  new WebGLRenderTarget(w, h, {
    type: HalfFloatType,
    depthBuffer: false,
    magFilter: filter,
    minFilter: filter,
    generateMipmaps: false,
  });

/** The eye's local adaptation, and the chain's last pass: the look, the lift, the tone mapping. */
export class LocalEye {
  /** The exposure the tone mapping will apply (the base, the player's brightness, the eye's): middle grey follows it. */
  exposure = 1;
  /**
   * The luminance (times the exposure) the eye adapts to: the base moves toward it. `MID` shows it as middle grey; a lower one keeps a
   * picture low-key (the room at night), and the metered eye's key keeps the mean where the meter put it (`board3d.ts`).
   */
  key = MID;
  /** The share of the base's distance above the key it keeps: `HIGH_C` by day; more at night, so the lamps' pools stand out of the dark. */
  high = HIGH_C;
  /** 0: off; 1: the whole lift. */
  strength = 1;
  private lum = target(1, 1, NearestFilter);
  private grid = target(1, 1, NearestFilter);
  private blur = target(1, 1, LinearFilter);
  private down: ShaderMaterial;
  private build = new ShaderMaterial({
    uniforms: { tLum: { value: this.lum.texture }, lumSize: { value: [1, 1] }, gx: { value: 1 } },
    vertexShader: VERT,
    fragmentShader: GRID_FRAG,
  });
  private smooth = new ShaderMaterial({
    uniforms: { tGrid: { value: this.grid.texture }, grid: { value: [1, 1] } },
    vertexShader: VERT,
    fragmentShader: BLUR_FRAG,
  });
  private finish: RawShaderMaterial;
  private quad = new FullScreenQuad();
  /** The renderer's tone mapping and colour space that the finish's defines stand for. */
  private outputKey = '';

  /** `look` (the room's grade): its uniforms are shared, so a value set on them holds in the eye's grid and in the finish alike. */
  constructor(w: number, h: number, look: eyeshaderTypes.Look = SAME) {
    this.down = new ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, px: { value: [0, 0] }, ...look.uniforms },
      vertexShader: VERT,
      fragmentShader: downFrag(look),
    });
    this.finish = new RawShaderMaterial({
      name: 'Finish',
      uniforms: {
        tDiffuse: { value: null },
        tGrid: { value: this.blur.texture },
        size: { value: [1, 1] },
        grid: { value: [1, 1] },
        midLog: { value: 0 },
        strength: { value: 1 },
        keep: { value: [SHADOW_C, HIGH_C, MAX_UP, MAX_DOWN] },
        toneMappingExposure: { value: 1 },
        ...look.uniforms,
      },
      vertexShader: FINISH_VERT,
      fragmentShader: finishFrag(look),
    });
    this.setSize(w, h);
  }

  /** Sets the finish's defines to `r`'s tone mapping and colour space (as three's OutputPass): a change makes its program again. */
  output(r: threeTypes.WebGLRenderer): void {
    const key = `${r.toneMapping}|${r.outputColorSpace}`;
    if (key === this.outputKey) {
      return;
    }
    this.outputKey = key;
    const d: Record<string, string> = {},
      tone = TONE[r.toneMapping];
    if (tone) {
      d['TONE'] = tone;
    }
    if (ColorManagement.getTransfer(r.outputColorSpace) === SRGBTransfer) {
      d['SRGB_TRANSFER'] = '';
    }
    this.finish.defines = d;
    this.finish.needsUpdate = true;
  }

  setSize(w: number, h: number): void {
    const lw = Math.max(1, Math.ceil(w / DOWN)),
      lh = Math.max(1, Math.ceil(h / DOWN)),
      [gx, gy] = gridSize(w, h);
    this.lum.setSize(lw, lh);
    this.grid.setSize(gx * BINS, gy);
    this.blur.setSize(gx * BINS, gy);
    this.down.uniforms['px']!.value = [1 / w, 1 / h];
    this.build.uniforms['lumSize']!.value = [lw, lh];
    this.build.uniforms['gx']!.value = gx;
    this.smooth.uniforms['grid']!.value = [gx, gy];
    this.finish.uniforms['size']!.value = [w, h];
    this.finish.uniforms['grid']!.value = [gx, gy];
  }

  /** Is the eye on? Then `adapt` must run before each `draw`. */
  get on(): boolean {
    return this.strength > 0;
  }

  private step(renderer: threeTypes.WebGLRenderer, m: ShaderMaterial, to: WebGLRenderTarget | null): void {
    this.quad.material = m;
    renderer.setRenderTarget(to);
    this.quad.render(renderer);
  }

  /** The grid of `picture` (the scene's light), in three small passes: a quarter of the picture, the grid, its blur. */
  adapt(renderer: threeTypes.WebGLRenderer, picture: threeTypes.Texture): void {
    this.down.uniforms['tDiffuse']!.value = picture;
    this.step(renderer, this.down, this.lum);
    this.step(renderer, this.build, this.grid);
    this.step(renderer, this.smooth, this.blur);
  }

  /**
   * Draws `picture` to `to` (null: the screen) with the look, the lift (from the grid `adapt` made, while the eye is `on`) and the tone
   * mapping, in one full-screen pass. `weight` under 1 mixes it into what `to` holds (the still view's refinement, `Post.refine`): the caller
   * keeps the renderer from clearing `to`.
   */
  draw(
    renderer: threeTypes.WebGLRenderer,
    picture: threeTypes.Texture,
    { to = null, weight = 1 }: { to?: WebGLRenderTarget | null; weight?: number } = {},
  ): void {
    this.output(renderer);
    const f = this.finish;
    f.blending = weight < 1 ? CustomBlending : NoBlending;
    f.blendSrc = ConstantAlphaFactor;
    f.blendDst = OneMinusConstantAlphaFactor;
    f.blendAlpha = weight;
    const a = this.finish.uniforms;
    a['tDiffuse']!.value = picture;
    a['midLog']!.value = Math.log2(this.key / this.exposure);
    (a['keep']!.value as number[])[1] = this.high;
    a['strength']!.value = this.on ? this.strength : 0;
    a['toneMappingExposure']!.value = renderer.toneMappingExposure;
    this.step(renderer, this.finish, to);
  }

  dispose(): void {
    for (const t of [this.lum, this.grid, this.blur]) {
      t.dispose();
    }
    for (const m of [this.down, this.build, this.smooth, this.finish]) {
      m.dispose();
    }
    this.quad.dispose();
  }
}
