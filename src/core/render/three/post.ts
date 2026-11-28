// The post chain: the scene, ambient occlusion (contact shadows in every corner and under every part), bloom (the RGB, the screen, the lamp glow),
// the selection outline (a thin cyan edge round the picked part, 3D_STYLE.md "Outline"; after the bloom, so the edge never glows), the room's grade, the eye's local adaptation (`localeye.ts`:
// the dark lifted, the bright held back), then tone mapping. The outline runs only while something is picked.
// The scene is drawn once a frame: the passes after it read its depth. A stock GTAOPass and OutlinePass each draw the whole scene again, shadow maps included.
// Each full-screen pass writes a target that a phone's tile GPU sends out to memory and reads back (PERF21): the chain runs only the passes
// that are on (`steps`), the AO and the outline draw on the scene's picture in one target, and the grade, the eye and the tone mapping are one
// draw to the screen (`LocalEye.draw`). At Low with nothing picked: the scene, the eye's three small passes, the finish.
// The passes are in `postpasses.ts`, the order and the look in `postchain.ts`, the light meter in `postmeter.ts`, the still view in `poststill.ts`.
import { HalfFloatType, Vector2, WebGLRenderTarget } from 'three';
import type * as threeTypes from 'three';
import { pixelRatio } from '@/app/graphics';
import type * as graphicsTypes from '@/app/graphics';
import { must } from '../must';
import { BASE_EXPOSURE } from './init';
import { startPassPrograms } from './compile';
import type * as compileTypes from './compile';
import { HIGH_C, LocalEye, MID } from './localeye';
import { grade, roomness, steps } from './postchain';
import type * as postchainTypes from './postchain';
import { LightMeter } from './postmeter';
import { AO_SCALE, PickOutline, ScenePass, emitterBloom, occlusion, setLevels } from './postpasses';
import type * as postpassesTypes from './postpasses';
import { StillMean } from './poststill';

export { roomness, steps } from './postchain';
export { meterMean } from './postmeter';
export { REFINE, jitter } from './poststill';

/** What the post chain takes from the graphics settings. */
export type PostOptions = Pick<graphicsTypes.Graphics, 'ao' | 'bloom' | 'msaa' | 'scale' | 'brightness'>;

/** The renderer a chain draws with, and the screen's size in CSS pixels. */
export interface PostScreen {
  renderer: threeTypes.WebGLRenderer;
  w: number;
  h: number;
}

/**
 * The local eye's strength from the board view in (it is 1 in the room's views). The case is a dark box with a bright room round it: with one
 * exposure the frame's bright edge sets the meter, and the board and its parts fall to black shapes. A person's eye at that distance adapts
 * to the inside. Half the room's lift keeps the parts' own contrast (a heatsink still has a dark side) and shows them.
 */
const BOARD_EYE = 0.5;

export class Post {
  private readonly renderer: threeTypes.WebGLRenderer;
  private readonly scene: ScenePass;
  private readonly outline: PickOutline;
  private readonly ao: postpassesTypes.Passes['ao'];
  private readonly bloom: postpassesTypes.Passes['bloom'];
  private readonly aoSize: { value: Vector2 };
  /** The blend's uniform for the camera's near and far planes (the camera moves them with the distance), and the camera it reads. */
  private readonly nearFar: { value: Vector2 };
  private readonly camera: threeTypes.PerspectiveCamera;
  private readonly look = grade();
  private readonly local: LocalEye;
  /** The picture the AO, the outline and the bloom draw on. */
  private readonly work: WebGLRenderTarget;
  private reach = 900;
  private brightness = 1;
  private eye = 1;
  private readonly light = new LightMeter();
  /** The still view's refinement (`refine`). */
  private readonly still: StillMean;

  constructor(chain: PostScreen & postpassesTypes.ChainFrame) {
    const { renderer, camera, w, h } = chain;
    this.renderer = renderer;
    this.camera = camera;
    this.scene = new ScenePass(chain);
    this.work = new WebGLRenderTarget(w, h, { type: HalfFloatType, depthBuffer: false });
    const { depth } = this.scene;
    ({ ao: this.ao, nearFar: this.nearFar, aoSize: this.aoSize } = occlusion(chain, depth));
    this.outline = new PickOutline(new Vector2(w, h), camera, depth);
    this.bloom = emitterBloom(w, h);
    this.local = new LocalEye(w, h, this.look);
    this.local.output(renderer);
    this.still = new StillMean({
      renderer,
      camera,
      draw: (to, weight) => {
        this.draw(to, weight);
      },
    });
    this.setSize(w, h);
  }

  /** The exposure the tone mapping applies: the base, the player's brightness and the eye's adaptation. The local eye's middle grey follows it. */
  private expose(): void {
    const exposure = BASE_EXPOSURE * this.brightness * this.eye;
    this.local.exposure = exposure;
    this.renderer.toneMappingExposure = exposure;
  }

  /** The graphics settings (`app/graphics.ts`): the passes, the multisampling and the pixels drawn. A new sample count frees the targets, so it costs a frame; the same one costs nothing. */
  apply(g: PostOptions, { renderer, w, h }: PostScreen): void {
    setLevels({ ao: this.ao, bloom: this.bloom }, g);
    const t = this.scene.target;
    if (t.samples !== g.msaa) {
      t.samples = g.msaa;
      t.dispose();
    }
    const ratio = pixelRatio(g.scale);
    this.brightness = g.brightness;
    this.expose();
    if (ratio === renderer.getPixelRatio()) {
      return;
    }
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h);
    this.setSize(w, h);
  }

  /**
   * The occlusion's reach for a view `height` world units tall: a board part's 900 up to the board view, then wider with the view, so a room
   * view darkens its corners, the floor under the bed and the desk (4000, about 20 cm, from the room's overview out). The grade fades
   * out on the way in. The local eye falls to `BOARD_EYE` and stays: from the board view in the metered eye sets the mean (`board3d.ts`).
   */
  setReach(height: number): void {
    const k = roomness(height),
      r = Math.round(900 + k * 3100);
    this.look.uniforms.k.value = k;
    this.local.strength = this.dark ? 0 : BOARD_EYE + (1 - BOARD_EYE) * k;
    if (this.reach === r) {
      return;
    }
    this.reach = r;
    // a wide reach samples evenly out to its edge (a room corner fades over its whole width), a part's stays weighted to the contact. Only
    // what is near in depth occludes (the bed's side must not shade the wall a metre behind it); the sparser samples are smoothed over more pixels.
    // Uniforms only: the pass rebuilds its shader for a new fall-off (set here straight on the uniform) or a new ring count, and a flight would
    // rebuild it every frame, slow enough for auto-adjust to drop the AO.
    this.ao.updateGtaoMaterial({ radius: r, thickness: 600 + k * 1200, distanceExponent: 1.4 - k * 0.4 });
    must(this.ao.gtaoMaterial.uniforms['distanceFallOff'], 'fall-off uniform').value = 1 - k * 0.6;
    this.ao.updatePdMaterial({ radius: (4 + k * 16) * AO_SCALE });
  }

  /** A lens darkens the picture on purpose (the power lens: everything that is no power part goes near black). */
  private dark = false;

  /**
   * Put the local eye out while a lens darkens the picture on purpose (`on`): it lifts the dark by most of its distance from middle grey (`SHADOW_C`), which would give the
   * veil back. The host holds the metered eye too (`Eye.hold`). Takes effect from the next `setReach`, which the host calls each frame.
   */
  setDark(on: boolean): void {
    this.dark = on;
  }

  /** The eye's adaptation (`board3d.ts`): the exposure's factor `k` over the base and the player's brightness, the local eye's `key` and `high`. */
  setEye(k: number, key = MID, high = HIGH_C): void {
    this.eye = k;
    this.local.key = key;
    this.local.high = high;
    this.expose();
  }

  /**
   * A drawn frame's mean luminance, before the exposure: log-averaged over the picture, weighted to its middle, as a camera's meter. Call it
   * after each drawn frame. Every fourth call starts a reading; the GPU gives it back a frame or more later (`LightMeter`). It returns a
   * reading once, when it has come (null between, and always where a float target cannot be read back).
   */
  meter(): number | null {
    return this.light.measure(this.renderer, this.scene.target.texture);
  }

  /** The reading that came since the last call, if any: a view drawn on demand asks on its ticks with no draw too, for its last frame's. */
  metered(): number | null {
    return this.light.take();
  }

  setOutlined(objects: threeTypes.Object3D[]): void {
    this.outline.enabled = objects.length > 0;
    if (this.outline.enabled || this.outline.selectedObjects.length > 0) {
      this.outline.pick(objects);
    }
  }

  /** The size in CSS pixels: each target and pass takes it times the renderer's pixel ratio. */
  setSize(w: number, h: number): void {
    const ratio = this.renderer.getPixelRatio(),
      pw = w * ratio,
      ph = h * ratio;
    this.scene.setSize(pw, ph);
    this.work.setSize(pw, ph);
    this.still.setSize(pw, ph);
    const aw = Math.ceil(pw * AO_SCALE),
      ah = Math.ceil(ph * AO_SCALE);
    this.ao.setSize(aw, ah);
    this.aoSize.value.set(aw, ah);
    // the outline's edge is found at half size (the pass's default), so 0.5 texel there is about 1 pixel of the screen
    this.outline.edgeThickness = 0.5 * ratio;
    this.outline.setSize(pw, ph);
    this.bloom.setSize(pw, ph);
    this.local.setSize(pw, ph);
  }

  /** The steps a frame runs now, in their order. */
  steps(): postchainTypes.Step[] {
    return steps({ ao: this.ao.enabled, outline: this.outline.enabled, bloom: this.bloom.enabled, eye: this.local.on });
  }

  /**
   * One more frame of a still view (LPC10): the same picture, the projection moved by a part of a pixel (`jitter`), mixed into the mean of
   * the frames before it, and the mean shown. After `REFINE` frames each pixel holds that many samples: smooth edges with no multisampling.
   * A view calls it only on a tick with no draw of its own (nothing moves, so nothing leaves a trail); any `render` starts it again.
   * False: the picture is done, nothing was drawn.
   */
  refine(): boolean {
    return this.still.add(this.scene.target);
  }

  render(): void {
    this.still.restart();
    this.draw(null, 1);
  }

  private draw(to: WebGLRenderTarget | null, weight: number): void {
    const r = this.renderer,
      was = r.getRenderTarget();
    let picture = this.scene.target;
    this.nearFar.value.set(this.camera.near, this.camera.far);
    for (const s of this.steps()) {
      switch (s) {
        case 'scene': {
          this.scene.draw(r);
          break;
        }
        case 'ao': {
          this.ao.render(r, this.work, picture, 0, false);
          picture = this.work;
          break;
        }
        case 'copy': {
          this.scene.copyTo(r, this.work);
          picture = this.work;
          break;
        }
        // (these two draw on the picture: their write target goes unused)
        case 'outline': {
          this.outline.render(r, this.work, picture, 0, false);
          break;
        }
        case 'bloom': {
          this.bloom.render(r, this.work, picture, 0, false);
          break;
        }
        case 'eye': {
          this.local.adapt(r, picture.texture);
          break;
        }
        case 'finish': {
          const auto = r.autoClear;
          if (weight < 1) {
            r.autoClear = false; // (the finish mixes into what `to` holds: a clear would empty it)
          }
          this.local.draw(r, picture.texture, { to, weight });
          r.autoClear = auto;
          break;
        }
        // no default
      }
    }
    r.setRenderTarget(was);
  }

  /** Frees every target and pass of the chain (a screen that owns its chain, as Build my PC, at its close). The renderer is the caller's. */
  dispose(): void {
    for (const p of [this.light, this.scene, this.ao, this.outline, this.bloom, this.local, this.still]) {
      p.dispose();
    }
    // (three's own dispose leaves these)
    for (const m of [this.ao.gtaoMaterial, this.ao.blendMaterial, this.bloom.materialHighPassFilter]) {
      m.dispose();
    }
    this.work.dispose();
  }

  /**
   * Starts linking the passes' programs (`compile.ts`): the AO's alone takes seconds on ANGLE D3D11. The outline's too, though it runs only
   * once something is picked. The finish's defines stand as it will draw (`LocalEye.output`).
   */
  startPrograms(r: threeTypes.WebGLRenderer): compileTypes.Program[] {
    this.local.output(r);
    const on: object[] = [this.scene];
    if (this.ao.enabled) {
      on.push(this.ao);
    }
    on.push(this.outline);
    if (this.bloom.enabled) {
      on.push(this.bloom);
    }
    return startPassPrograms(r, [...on, this.local, { meter: this.light.quad }]);
  }
}
