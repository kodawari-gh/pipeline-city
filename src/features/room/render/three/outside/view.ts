/* oxlint-disable import/max-dependencies -- the view puts together each part of the city and its picture */
// The view out of the room's window: a real city in 3D (`plan.ts`), drawn from where the room's camera stands, moved out to the
// fifteenth floor (`toOutside`), into a supersampled target the size of the window on screen: each frame while the eye moves, each few
// (`EVERY`) while it holds still, and only what the camera sees (`sweep.ts`). The window's quad shows that picture, each
// screen pixel its block's average, so the perspective is the room camera's own: the street below, the roofs of the blocks across, the avenue
// down to the downtown towers, the hills. Its light: the hour's sky (`sky.ts`, also the environment its materials take as sky light and
// reflections, so the glass towers mirror it), the sun with its shadows, the light our own tower throws back, the lamps, the lit windows at
// night (the moon's light is the night sky's; the lights follow the sky's dark from 17:00, not the room's daylight, and each building's
// windows come on at their own time, `lightsAt`), each sign's light on its wall (`signlight.ts`), the soft glow round every bright thing at night
// (`glow.ts`), and the haze over it all, with a lit mist under it at night (`haze.ts`). At the warm hour the air takes the sky's bands. The traffic
// moves on each frame (`traffic.ts`, drawn by `cars.ts`), the signals with it, steam rises off a few roofs (`steam.ts`). As the light goes the room
// itself shows faintly in the glass (`mirror.ts`), only its lit screen and lamps over the dark city.
// Another camera (the room's probe) sees the window as the sky's cube instead.
import { Vector2 } from 'three';
import type * as threeTypes from 'three';
import { startPrograms, startShadowPrograms } from '@/core/render/three/compile';
import type * as compileTypes from '@/core/render/three/compile';
import { citySteps, shadowSize } from './citybuild';
import type * as citybuildTypes from './citybuild';
import { CityDraw } from './citydraw';
import { LOW_EVERY, cityCuts } from './detail';
import type * as detailTypes from './detail';
import { disposeKit } from './kit';
import type { PictureSize } from './picture';
import { buildings } from './plan';
import { SUPER, windowQuad } from './quad';
import type * as quadTypes from './quad';
import { outsideDraws } from './sight';
import type * as signlightTypes from './signlight';
import { skyUniformsOf } from './sky';
import { disposeGeometries } from './parts';
import { massSteps } from './towers/rings';
import { EVERY } from './viewstate';
import type { Look, MakeOptions, Shot, ViewOptions } from './viewtypes';
import { cropOf, driftOf, screenBox } from './windowbox';

/**
 * The glass's share of the light: a neutral grey glass, the same at every hour, so the bright day keeps to the room's exposure and the night
 * city is as dim through it as the day's. The room's light from outside (the sky's, the sun's) takes the same share (`room3d/frame.ts`).
 */
export const GLASS_T = 0.47;

export { EVERY } from './viewstate';

/** The eye's move of the window's box (the frame's pixels) that has the picture drawn again at once. */
const HOLD_PX = 1;
/** At Low the steam and the leaves' sway stand at this clock (s): their poses at that instant, for good. */
const STILL_T = 0;

export class OutsideView extends CityDraw {
  /** The quad in the window's opening (room units). */
  readonly mesh: quadTypes.QuadMesh;
  readonly detail: detailTypes.CityDetail;
  private readonly cuts: detailTypes.CityCuts;

  /** The window's quad (room units: its middle, its size, the depth of the glass). */
  constructor(
    rect: quadTypes.WindowRect,
    { detail = 'high', cuts = cityCuts(detail), defer = false }: ViewOptions = {},
  ) {
    super();
    this.detail = detail;
    this.cuts = cuts;
    const { quad, mesh } = windowQuad(rect, this.env.cube.texture, GLASS_T);
    this.quad = quad;
    this.mesh = mesh;
    mesh.onBeforeRender = (r, _s, camera) => {
      const live = camera === this.live && Boolean(this.target);
      this.quad.uniforms.live.value = live ? 1 : 0;
      if (live) {
        this.eye.begin(r);
      }
    };
    mesh.onAfterRender = (r) => {
      this.eye.end(r);
    };
    if (!defer) {
      const run = this.build();
      while (run.next().done !== true) {
        /* every step in a row */
      }
    }
  }

  /**
   * The buildings' geometry, which needs no texture, a slice at a time (`massSteps`; a `yield` is a turn for the page): the boot builds it while
   * the baked textures load (`make`), and `build` takes it in place of building it. The same geometry as `build` makes.
   */
  *massing(): Generator<unknown, void> {
    const blocks = buildings(),
      washes: signlightTypes.SignWash[] = [];
    const detail = this.cuts.far ? 'low' : 'high';
    this.early = { blocks, washes, rings: yield* massSteps(blocks, washes, { detail }) };
  }

  /**
   * The city's geometry and lights, in steps. Each `yield` names the work that comes next and how far along the city is (0 to 1): a caller may
   * give the page a turn there (`make`); the constructor runs the steps in a row. The city holds the page for about 1.6 s in all
   * (docs/render/load.md).
   */
  *build(): Generator<citybuildTypes.Step> {
    this.every = this.cuts.cadence ? LOW_EVERY : EVERY;
    this.clockCut = this.cuts.clock;
    const { scene, haze, traffic, carLight, lampLight } = this;
    const base: citybuildTypes.CityBase = {
      scene,
      envScene: this.env.scene,
      haze,
      traffic,
      carLight,
      lampLight,
      ...this.lights,
    };
    const { lamps, ...city } = yield* citySteps(base, this.cuts, this.early);
    // the rest of the city's fields (`City`) are the view's own
    Object.assign(this, city);
    this.lamps.push(...lamps);
    this.early = null;
    this.setShadows(3);
  }

  /**
   * The city built a step at a time: `between` runs before each step, told its name and how far along the city is, so the page can paint and
   * answer a click between the long steps (the boot, `prepareCity`). The same city as `new OutsideView(…)`. `early`: the boot builds the
   * buildings first, in slices with `turn` between, while `until` (the baked textures) loads, and the first step waits for `until`.
   */
  static async make(rect: quadTypes.WindowRect, { detail, between, early }: MakeOptions): Promise<OutsideView> {
    const view = new OutsideView(rect, { detail, defer: true });
    if (early) {
      // the buildings need no texture: they build in slices while the textures (`until`) load, a turn between for that load to go on
      const mass = view.massing();
      for (let step = mass.next(); step.done !== true; step = mass.next()) {
        // oxlint-disable-next-line no-await-in-loop -- a turn for the page between two slices, in order
        await early.turn();
      }
      await early.until;
    }
    const run = view.build();
    for (let step = run.next(); step.done !== true; step = run.next()) {
      // oxlint-disable-next-line no-await-in-loop -- each step waits for its turn, in order
      await between(step.value.label, step.value.share);
    }
    return view;
  }

  /** The sun's shadow map at `level` of the graphics settings. */
  setShadows(level: number): void {
    shadowSize(this.lights.sun, level);
    this.sunMap.ask();
  }

  /** The hour's sky and light (a few times a game hour), the clouds' drift and the wind every frame. */
  frame(hour: number, t: number): void {
    this.age++;
    const clock = this.off.has('freeze') ? this.clock : t;
    const sky = skyUniformsOf(this.sky.uniforms);
    sky.time.value = clock;
    // at Low the steam and the leaves hold still (`STILL_T`); the lit windows and the haze keep the real clock
    const still = this.clockCut ? STILL_T : clock;
    this.leaf.time.value = still;
    this.steam.time.value = still;
    this.facade.time.value = clock;
    this.haze.hzTime.value = clock;
    this.clock = clock;
    const key = Math.round(hour * 30);
    if (key === this.key) {
      return;
    }
    this.key = key;
    this.envDirty = true;
    this.light(hour, sky);
    this.sunMap.frame(hour);
  }

  /**
   * Draw the view for `camera` (the room's, this frame) into the window's picture: the camera moved outside, cropped to the window's box on
   * screen, and the room in the glass as the light goes. Call it before the frame's own draw. `room`: the scene the window stands in; `samples`:
   * the multisampling of the frame's scene target.
   */
  draw(renderer: threeTypes.WebGLRenderer, room: threeTypes.Scene, shot: Shot): void {
    if (!outsideDraws(Boolean(this.mesh.parent), this.mesh.visible)) {
      this.live = null;
      this.age = 0;
      return;
    }
    const look = this.look(renderer, shot);
    if (look) {
      this.paint(renderer, room, look);
    }
  }

  /** This frame's look at the window; null when the picture needs no draw. */
  private look(renderer: threeTypes.WebGLRenderer, { camera, samples }: Shot): Look | null {
    camera.updateMatrixWorld();
    this.mesh.updateWorldMatrix(true, false);
    const size = renderer.getDrawingBufferSize(new Vector2()),
      fw = size.x,
      fh = size.y;
    const frame = `${fw}x${fh}x${samples}`,
      moved = this.eye.look(renderer, camera, frame);
    // the eye sees no window, and has not moved: the picture stands as it is, ready when something moves off the window
    if (this.eye.hidden && this.live === camera) {
      this.age = 0;
      return null;
    }
    const shown = this.live === camera;
    this.live = null;
    // the window's box on screen, and how near its nearest corner is
    const box = screenBox(this.mesh, camera),
      crop = cropOf(box, { fw, fh, moved });
    if (!crop) {
      this.age = 0;
      return null;
    }
    // the eye has held (nearly) still since the picture was drawn: it stands for a few ticks (`EVERY`, counted by `frame`)
    const drift = driftOf(box, this.box, { fw, fh, moved });
    if (shown && frame === this.boxFrame && drift < HOLD_PX && this.age < this.every) {
      this.live = camera;
      return null;
    }
    this.age = 0;
    this.box.set(box.x0, box.y0, box.x1, box.y1);
    this.boxFrame = frame;
    return { camera, samples, fw, fh, moved, box, crop };
  }

  private pictureSize({ samples, crop }: Look): PictureSize {
    // the picture's target, supersampled (then at most 2 samples each; City 1x draws it at 1 pixel, the same samples)
    const ss = samples > 0 && !this.off.has('flat') ? SUPER : 1,
      ms = Math.min(samples, 2);
    return { rw: (crop.rr - crop.rx) * ss, rh: (crop.rb - crop.ry) * ss, ss, ms };
  }

  /** Draws the picture, and the room in the glass over it. */
  private paint(renderer: threeTypes.WebGLRenderer, room: threeTypes.Scene, look: Look): void {
    const { camera, fw, fh, moved, crop } = look,
      size = this.pictureSize(look);
    const t = this.picture.fit(size);
    this.target = t;
    this.quad.uniforms.tOut.value = t.texture;
    const shadowNow = this.stage({ ...look, size });
    if (this.envDirty) {
      this.envDirty = false;
      this.env.update(renderer, this.scene);
    }
    const was = renderer.getRenderTarget();
    this.render(renderer, { target: t, w: size.rw, h: size.rh }, shadowNow);
    const at = this.mirrorAt;
    this.glass.draw(renderer, room, { at, camera, mesh: this.mesh, quad: this.quad, fw, fh, moved });
    renderer.setRenderTarget(was);
    this.lights.sun.shadow.autoUpdate = false;
    if (shadowNow) {
      this.sunMap.drawn();
    }
    this.quad.uniforms.off.value.set(crop.rx, fh - crop.rb);
    this.quad.uniforms.ss.value = size.ss;
    this.quad.uniforms.inv.value.set(1 / t.width, 1 / t.height);
    this.live = camera;
  }

  /**
   * Starts linking the programs the view draws with (`compile.ts`): its city's and its sky's, those of its sun's shadow (drawn with the city, with
   * the city's own lights: other keys than the room's), and with the `room` it stands in, its glass's.
   */
  startPrograms(r: threeTypes.WebGLRenderer, room?: threeTypes.Scene): compileTypes.Program[] {
    this.env.stand(r, this.scene);
    return [
      ...startPrograms(r, this.scene, { cam: this.cam }),
      ...startShadowPrograms(r, this.scene, { cam: this.cam }),
      ...startPrograms(r, this.env.scene, { cam: this.cam }),
      ...(room ? this.glass.startPrograms(r, room) : []),
    ];
  }

  dispose(): void {
    this.eye.dispose();
    this.picture.dispose();
    this.env.dispose();
    this.lights.sun.shadow.map?.dispose();
    const { fleet, signals, sky, disposables, kit } = this;
    fleet.dispose();
    this.glow.dispose();
    this.glass.dispose();
    signals.mesh.dispose();
    for (const m of [signals.mesh.material].flat()) {
      m.dispose();
    }
    for (const s of [this.scene, this.env.scene]) {
      disposeGeometries(s);
    }
    this.mesh.geometry.dispose();
    sky.dispose();
    for (const m of disposables) {
      m.dispose();
    }
    disposeKit(kit);
    this.quad.dispose();
  }
}
