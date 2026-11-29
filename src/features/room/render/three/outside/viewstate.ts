// What the view out of the window keeps between frames (`view.ts`): its scene, its lights, the uniforms its materials share, the built city
// and the state of the picture's last draw.
/* oxlint-disable import/max-dependencies -- the class holds one field of each part of the view */
import { PerspectiveCamera, Scene, Vector4 } from 'three';
import type * as threeTypes from 'three';
import type * as carMaterialTypes from './carMaterial';
import { skyLights } from './citybuild';
import type * as citybuildTypes from './citybuild';
import { Cull } from './cull';
import { EyeWatch } from './eyewatch';
import { RoomInGlass } from './glasspass';
import { CityGlow } from './glow';
import type * as hazeTypes from './haze';
import { hazeStart } from './hour';
import type * as lamplightTypes from './lamplight';
import type * as lowfacadeTypes from './lowfacade';
import { CityPicture } from './picture';
import type * as quadTypes from './quad';
import { SkyEnv } from './skyenv';
import { SunMap } from './sunmap';
import { Traffic } from './traffic';

/**
 * While the eye holds still the picture is drawn each this many frames: the traffic, the leaves, the clouds and the steam move on slowly at
 * that distance. An eye that moves the window's box by `HOLD_PX` (the frame's pixels) or more has it drawn again at once.
 */
export const EVERY = 3;

export class ViewState {
  /** Read and set by the `?debug` layers (`app/debug/city-layers.ts`), not by other callers. */
  scene = new Scene();
  /** The window's quad's material. */
  protected quad!: quadTypes.QuadMaterial;
  protected cam = new PerspectiveCamera();
  protected picture = new CityPicture();
  /** The picture's target (none before the first draw). */
  protected target: threeTypes.WebGLRenderTarget | null = null;
  protected env = new SkyEnv();
  /** The sky has changed since its environment was last filtered. */
  protected envDirty = true;
  protected lights = skyLights();
  /** The lamps' PointLights. */
  lamps: threeTypes.PointLight[] = [];
  /** Low's buildings' analytic lamp term (null at High, where the PointLights light the walls). */
  lowLamps: lowfacadeTypes.LowLamps | null = null;
  protected haze: hazeTypes.HazeUniforms = hazeStart();
  protected traffic = new Traffic();
  protected carLight: carMaterialTypes.CarLight = { night: { value: 0 } };
  protected lampLight: lamplightTypes.LampUniforms = { lampNight: { value: 0 } };
  protected glow = new CityGlow();
  protected glass = new RoomInGlass();
  /** How much the room shows in the glass at this hour. */
  protected mirrorAt = 0;
  /** The clock (s) the frame set, and the one the traffic has run to. */
  protected clock = 0;
  protected ran = -1;
  key = -1;
  /** When the sun's shadow map is drawn: on its steps, and not while it is at 0 (`sunmap.ts`). */
  protected sunMap = new SunMap();
  /** The camera the window's picture is drawn for this frame: the quad shows the picture only to it. */
  protected live: threeTypes.Camera | null = null;
  protected eye = new EyeWatch();
  protected cull = new Cull();
  /** The buildings' geometry, built before the textures were in (`massing`): `build` takes it in place of building it. */
  protected early: citybuildTypes.Massing | null = null;
  /** The window's box (its corners in the frame, -1 to 1) and the frame, at the picture's last draw, and the ticks (`frame`) it has stood since. */
  protected box = new Vector4();
  protected boxFrame = '';
  age = 0;
  /** `?debug` only (`app/debug/city-layers.ts`): the layers that are off, and the objects of those that hide objects. Empty unless the overlay turns one off. */
  off = new Set<string>();
  parts: Record<string, threeTypes.Object3D[]> = {};

  /** The built city (`citybuild.ts`'s `City`). The fields carry a `!`: `build` sets them, which the constructor runs, or the caller of a deferred view does. */
  protected kit!: citybuildTypes.City['kit'];
  protected sweeps!: citybuildTypes.City['sweeps'];
  protected leaf!: citybuildTypes.City['leaf'];
  protected facade!: citybuildTypes.City['facade'];
  protected steam!: citybuildTypes.City['steam'];
  protected fleet!: citybuildTypes.City['fleet'];
  protected signals!: citybuildTypes.City['signals'];
  protected sky!: citybuildTypes.City['sky'];
  protected dome!: citybuildTypes.City['dome'];
  /** Materials of the view's own, outside the kit. */
  protected disposables!: citybuildTypes.City['disposables'];

  /** The picture is due for its next draw (each `EVERY` ticks): a frame drawn on demand (docs/render/load.md) draws on this beat. */
  get due(): boolean {
    return this.age >= this.every;
  }
  /** The ticks between two draws of a still eye (`EVERY`; `LOW_EVERY` at Low). */
  protected every = EVERY;
  /** The Low cut of the steam and leaves' clock (`clock`, `detail.ts`): they stand at `STILL_T`. */
  protected clockCut = false;
}
