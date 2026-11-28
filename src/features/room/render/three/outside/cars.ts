// The cars (`traffic.ts` moves them, `plan.ts` parks the rest): a hatchback, a saloon and an estate, each a body extruded from its side
// profile with rounded edges and its wheel arches cut, a glasshouse set in from the body's sides under a roof in the paint, a pillar, mirrors,
// wheels with rims, lamps, a grille and plates; far off, a box with its lamps (`carModel.ts`). All are on one material (`carMaterial.ts`)
// that paints each part (the paint is the car's own colour) and lights the lamps: a moving car's head and tail lamps at night, its brake
// lights. The cars are instanced, a draw per model. Under each car its soft shadow; at night the pool of a moving car's head lamps on the
// road ahead, the red of its tail lamps behind (`carGround.ts`). The parked cars: `carParked.ts`; the moving ones: `carDrive.ts`.
/* oxlint-disable import/max-dependencies -- the fleet puts together each part of the cars */
import { Group, InstancedMesh } from 'three';
import type * as threeTypes from 'three';
import { AVENUE_HALF } from './carCull';
import { driveCars } from './carDrive';
import { road } from './carGround';
import { attribute, fleetMesh, must, upload } from './carInstances';
import { carMaterial } from './carMaterial';
import type * as carMaterialTypes from './carMaterial';
import { carGeometry, farGeometry } from './carModel';
import { parkedMeshes, placeParked } from './carParked';
import type * as carParkedTypes from './carParked';
import { withHaze } from './haze';
import type * as hazeTypes from './haze';
import { GRID } from './plan';
import type * as planTypes from './plan';
import { MODELS } from './traffic';
import type * as trafficTypes from './traffic';

export { ownAvenue, reach, within } from './carCull';
export { FULL_LOW, share } from './carDrive';
export { carMaterial } from './carMaterial';
export { parkCells } from './carParked';

// Every distance here runs from the window's point on the avenue (`GRID.av0`, z 0), the origin of the city's rings, trees and street too (CITY-07):
// the view passes it as the eye, so a car does not change its model when the camera moves.
/** Within this distance of the window (m) a car is its full model; further off, the box. */
const NEAR = 260;
/** At Low (the capped fleet), the same, the full model's range (m): further off, the box. */
const NEAR_LOW = 100;
/** At Low, a car further than this from the window (m) is not drawn at all, neither its full model nor its box: the far grid goes, the avenue stays (`CLIP_AVENUE_LOW`). */
const CLIP_LOW = 350;
/**
 * At Low, a car on the avenue the window looks down (within `AVENUE_HALF` of `GRID.av0`) is kept out to this distance of the window (m). The near
 * block east of the avenue hides it to the crossing at about 350 m, so the stretch the window shows starts there: `CLIP_LOW` alone left it empty.
 */
const CLIP_AVENUE_LOW = 900;

/** A point on the ground the fleet measures from. */
interface Eye {
  x: number;
  z: number;
}

/**
 * What the fleet looks like: the cars' light, the haze, the share of the moving cars that drive (1: all), and how many models there are
 * (fewer than `MODELS`: one mesh of them, the range `NEAR_LOW`).
 */
interface Look {
  light: carMaterialTypes.CarLight;
  haze: hazeTypes.HazeUniforms;
  scale?: number;
  models?: number;
}

/** Free an instanced mesh and its geometry. */
function drop(im: { geometry: threeTypes.BufferGeometry; dispose: () => void }): void {
  im.geometry.dispose();
  im.dispose();
}

/** Every car, only those the eye sees: the parked ones where they stand (`park`), the moving ones from the traffic at each draw (`update`). */
export class Fleet {
  readonly group = new Group();
  private readonly mat: threeTypes.MeshPhysicalMaterial;
  private readonly near: InstancedMesh[];
  private readonly far: InstancedMesh;
  /** The moving cars' meshes: each model near, the box. */
  private readonly moving: InstancedMesh[];
  private readonly pools: InstancedMesh;
  private readonly shades: InstancedMesh;
  /** The materials of the pools and the shadows. */
  private readonly roadMats: threeTypes.ShaderMaterial[];
  /** The parked cars, each model's mesh with its cars in cells (`parkCells`); their shadows lead the shadows' mesh. */
  private readonly still: carParkedTypes.Still[];
  private readonly parked: number;
  private readonly light: carMaterialTypes.CarLight;

  private readonly scale: number;
  private readonly capped: boolean;
  /** Within this distance of the window (m) a moving car is its full model; further off, the far box. */
  private readonly range: number;
  /** Past this distance of the eye (m) a car is not drawn (`CLIP_LOW` at Low, none at High); on the window's avenue, past `avenueClip`. */
  private readonly clip: number;
  private readonly avenueClip: number;
  private readonly traffic: trafficTypes.Traffic;
  /** Whether a car at `x`, `d2` (m²) from the window, is past the clip. */
  private clipped(x: number, d2: number): boolean {
    return (
      d2 > this.clip * this.clip && (Math.abs(x - GRID.av0) > AVENUE_HALF || d2 > this.avenueClip * this.avenueClip)
    );
  }

  constructor(
    traffic: trafficTypes.Traffic,
    parked: readonly planTypes.Car[],
    { light, haze, scale = 1, models = MODELS.length }: Look,
  ) {
    this.traffic = traffic;
    this.light = light;
    this.scale = scale;
    this.capped = models < MODELS.length;
    this.range = this.capped ? NEAR_LOW : NEAR;
    this.clip = this.capped ? CLIP_LOW : Infinity;
    this.avenueClip = this.capped ? CLIP_AVENUE_LOW : Infinity;
    const mat = carMaterial(light, !this.capped),
      n = traffic.cars.length,
      geos = MODELS.map((_, i) => carGeometry(i)).slice(0, models),
      box = farGeometry();
    this.mat = mat;
    withHaze(mat, haze);
    // the parked cars: each model's in one mesh, the box past `NEAR` of the window as for a moving car, their lamps dark, casting their shadows
    this.still = parkedMeshes(parked, { geos, far: box, mat, near: this.capped ? 0 : NEAR });
    for (const { im } of this.still) {
      this.group.add(im);
    }
    this.park();
    // the moving ones: each model near, the box far off
    this.near = geos.map((g) => fleetMesh(g, mat, n));
    this.far = fleetMesh(box, mat, n);
    this.moving = [...this.near, this.far];
    for (const im of this.moving) {
      im.receiveShadow = true;
      this.group.add(im);
    }
    // their pools of light, and the shadows under every car
    const { pools, poolMat, shades, shadeMat } = road({ light, haze, moving: n, parked });
    this.pools = pools;
    this.shades = shades;
    this.roadMats = [poolMat, shadeMat];
    this.parked = parked.length;
    // (the capped fleet of Low has no pools of light and no soft shadows: two draws fewer)
    if (!this.capped) {
      this.group.add(pools, shades);
    }
  }

  /**
   * The parked cars in their meshes: those in `seen` (the eye's frustum), or all of them (for a frame that draws the sun's shadows, which they
   * cast). They do not move: call it when the eye's frustum or the origin (`eye`) changes. A cell of them out of `seen` costs one test; in a
   * cell across its side, a car is tested on the planes the cell crosses (as `Frustum.intersectsSphere` on its ball). With the eye, a car past
   * `clip` of it is not placed (Low only).
   */
  park(seen?: threeTypes.Frustum, eye?: Eye, also?: threeTypes.Frustum): void {
    const dropped = (c: planTypes.Car): boolean =>
      eye !== undefined && this.clipped(c.x, (c.x - eye.x) ** 2 + (c.z - eye.z) ** 2);
    for (const still of this.still) {
      placeParked(still, { seen, also, dropped });
    }
  }

  /**
   * Move the traffic on by dt (s) and place each moving car the eye may see: its full model within `range` of the origin (`eye`), else the box.
   * `seen`: the eye's frustum. Each route is cut to it first (`reach`), so a car out of it costs nothing: not drawn, nor its soft shadow, nor
   * (at night) its lamps' pools, which reach into the view from a little further (`POOL_R`). The lamps' pools are drawn only at night.
   */
  update(dt: number, eye: Eye, seen?: threeTypes.Frustum): void {
    const night = this.light.night.value > 0;
    // (0.4 s at most a draw: after a pause the traffic does not run on for its whole length)
    this.traffic.step(Math.min(dt, 0.4));
    for (const im of this.moving) {
      im.count = 0;
    }
    const { traffic, near, far, pools, shades, parked, scale, range } = this;
    const clipped = (x: number, d2: number): boolean => this.clipped(x, d2);
    const n = driveCars({ traffic, near, far, pools, shades, parked, scale, range, clipped }, { eye, seen, night });
    this.send(night ? n : 0, n);
  }

  /** Send what a draw wrote: the moving cars' meshes, `lit` pools, and the shadows of the `n` moving cars. */
  private send(lit: number, n: number): void {
    for (const im of this.moving) {
      upload(im.instanceMatrix, 0, im.count);
      upload(must(im.instanceColor), 0, im.count);
      upload(attribute(im.geometry, 'lit'), 0, im.count);
    }
    const { pools, shades } = this;
    pools.count = lit;
    upload(pools.instanceMatrix, 0, pools.count);
    upload(attribute(pools.geometry, 'lit'), 0, pools.count);
    shades.count = this.parked + n;
    upload(shades.instanceMatrix, this.parked, n);
  }

  dispose(): void {
    this.group.traverse((o) => {
      if (o instanceof InstancedMesh) {
        drop(o);
      }
    });
    for (const im of [this.pools, this.shades]) {
      drop(im);
    }
    for (const mat of [this.mat, ...this.roadMats]) {
      mat.dispose();
    }
  }
}
