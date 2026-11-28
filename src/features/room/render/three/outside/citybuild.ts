// The city's geometry and lights, built in steps into the view's scene (`view.ts`).
/* oxlint-disable import/max-dependencies -- it puts each part of the city together, one module a part */
import { DirectionalLight, Group, HemisphereLight, Mesh, PointLight, Vector3 } from 'three';
import type * as threeTypes from 'three';
import { mergePalette, mergeStatic } from '@/core/render/three/merge';
import { withCanyon } from './canyon';
import { Fleet } from './cars';
import type * as carMaterialTypes from './carMaterial';
import { land } from './city';
import { LOW_CELL, LOW_FLEET } from './detail';
import type * as detailTypes from './detail';
import { withHaze } from './haze';
import type * as hazeTypes from './haze';
import { SHADOW_AT } from './hour';
import { makeKit } from './kit';
import type * as kitTypes from './kit';
import { withLampLight } from './lamplight';
import type * as lamplightTypes from './lamplight';
import type * as leafTypes from './leaf';
import { lowFacadeMaterial } from './lowfacade';
import type * as lowfacadeTypes from './lowfacade';
import { GRID, buildings, parked, trees } from './plan';
import type * as planTypes from './plan';
import { signWashes } from './signlight';
import type * as signlightTypes from './signlight';
import { skyDome, skyMaterial } from './sky';
import { roofSteam, steamUniforms } from './steam';
import type * as steamTypes from './steam';
import { Signals, street } from './street';
import type * as streetTypes from './street';
import { Sweep, sweptMerge } from './sweep';
import { facadeMaterial } from './towers/facade';
import type * as facadeTypes from './towers/facade';
import { massGeometries } from './towers/rings';
import type * as ringsTypes from './towers/rings';
import type { Traffic } from './traffic';
import { plantTrees } from './trees';

/** The sun's shadow map at each level of the graphics settings (0: none). */
const SHADOW_LEVELS = [0, 1024, 2048, 4096, 4096];
/** The sun's shadow covers this square round the near blocks (m), as seen from the sun. */
const SHADOW_HALF = 420;
/** The lamps whose light is drawn (the nearest to where the window looks, down the avenue); the rest only glow. */
const LIT_LAMPS = 8,
  LAMPS_AT = new Vector3(GRID.av0, 0, -70);

/** The next step of the build: its work, and how far along the city is (0 to 1). */
export interface Step {
  label: string;
  share: number;
}

/** The buildings' geometry, built before the textures are in. */
export interface Massing {
  blocks: planTypes.Building[];
  washes: signlightTypes.SignWash[];
  rings: ringsTypes.MassRing[];
}

/** What the view has before the city: its scenes, its lights and the uniforms its materials share. */
export interface CityBase {
  scene: threeTypes.Scene;
  envScene: threeTypes.Scene;
  haze: hazeTypes.HazeUniforms;
  traffic: Traffic;
  carLight: carMaterialTypes.CarLight;
  lampLight: lamplightTypes.LampUniforms;
  sun: DirectionalLight;
  bounce: DirectionalLight;
  moon: HemisphereLight;
}

/** The built city: what the view lights, cuts, draws and frees. */
export interface City {
  kit: kitTypes.Kit;
  sweeps: Sweep[];
  /** The lamps' PointLights, and Low's buildings' analytic lamp term (null at High, where the PointLights light the walls). */
  lamps: PointLight[];
  lowLamps: lowfacadeTypes.LowLamps | null;
  leaf: leafTypes.LeafUniforms;
  facade: facadeTypes.FacadeUniforms;
  steam: steamTypes.SteamUniforms;
  fleet: Fleet;
  signals: Signals;
  sky: threeTypes.ShaderMaterial;
  dome: Mesh;
  /** The layers' objects, for `?debug` (`app/debug/city-layers.ts`). */
  parts: Record<string, threeTypes.Object3D[]>;
  /** Materials of the view's own, outside the kit. */
  disposables: threeTypes.Material[];
}

/** The sun, our tower's light thrown back, and the moon's light at night. */
export const skyLights = (): Pick<CityBase, 'sun' | 'bounce' | 'moon'> => ({
  sun: new DirectionalLight(0xff_ff_ff, 0),
  bounce: new DirectionalLight(0xff_f1_e2, 0),
  // the moon's light at night, a faint blue from the sky (it casts no glints, which a moon as a light would on every roof)
  moon: new HemisphereLight(0x5a_6f_a8, 0x1c_1e_26, 0),
});

/** The sun's shadow map at `level` of the graphics settings. */
export function shadowSize(sun: DirectionalLight, level: number): void {
  const size = SHADOW_LEVELS[level] ?? 0,
    sh = sun.shadow;
  sun.castShadow = size > 0;
  if (sh.mapSize.x !== size || !size) {
    sh.map?.dispose();
    sh.map = null;
  }
  if (size) {
    sh.mapSize.set(size, size);
  }
  sh.radius = 2;
}

const on = (cut: boolean): detailTypes.CityDetail => (cut ? 'low' : 'high');

/** A mesh's materials; none for another object. */
const materialsOf = (o: threeTypes.Object3D): threeTypes.Material[] =>
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- only a drawn object has `material`, and it holds a Material or a list of them
  [(o as threeTypes.Object3D & { material?: threeTypes.Material | threeTypes.Material[] }).material ?? []].flat();

/**
 * The streets merged by material (their many small things in bearing order, cut by a sweep). With the palette cut the plain materials, which
 * differ only in colour and shine, are palette meshes; each is swept like the plain ones, or it would draw whole.
 */
function mergeStreets(
  still: Group,
  k: kitTypes.Kit,
  cuts: detailTypes.CityCuts,
): { sweeps: Sweep[]; palette: threeTypes.Material[] } {
  const palette: threeTypes.Material[] = [];
  if (cuts.palette) {
    mergePalette(still);
    still.traverse((o) => {
      if (o.name === 'merged') {
        palette.push(...materialsOf(o));
      }
    });
  }
  const cell = cuts.streets ? LOW_CELL : undefined;
  const sweeps = cuts.palette
    ? [...sweptMerge(still, palette, { cell, keep: ['_pc', '_prm'] }), ...sweptMerge(still, [k.lantern], { cell })]
    : sweptMerge(still, [k.paint, k.yellow, k.iron, k.post, k.soil, k.lantern, k.trim, k.kerb], { cell });
  mergeStatic(still);
  return { sweeps, palette };
}

/** The lamps the window looks at: the buildings take them as an analytic term at Low (`lowfacade.ts`), the street takes them as PointLights. */
const windowLamps = (lights: readonly Vector3[]): Vector3[] =>
  lights.toSorted((a, b) => a.distanceTo(LAMPS_AT) - b.distanceTo(LAMPS_AT)).slice(0, LIT_LAMPS);

/** The first two steps: the streets, and the buildings' material. */
function* streetSteps(cuts: detailTypes.CityCuts) {
  yield { label: 'Laying the streets', share: 0 };
  // the buildings on their facade's material, ring by ring, the trees and the land in their own (each Low cut by its flag, `detail.ts`: High has none)
  const kit = makeKit(),
    ts = trees();
  const still = new Group(),
    st = street(kit, ts, { detail: on(cuts.streets), furniture: on(cuts.furniture) });
  still.add(st.group);
  yield { label: 'Merging the streets', share: 0.2 };
  const merged = mergeStreets(still, kit, cuts);
  const lampAt = windowLamps(st.lights);
  const lowFac = cuts.facade ? lowFacadeMaterial(lampAt) : null,
    facade = lowFac ?? facadeMaterial();
  return { kit, ts, still, signals: st.signals, ...merged, lampAt, facade, lowLamps: lowFac?.lamps ?? null };
}

/** The buildings, their signs' light, the roofs' steam and the land. */
function raiseTowers({ haze }: CityBase, { cuts, early, kit, facade }: TowerParts) {
  const blocks = early?.blocks ?? buildings(),
    washes = early?.washes ?? [],
    // (no steam with the steam cut: a plume is a draw for a few roofs)
    steam = cuts.steam ? null : roofSteam(blocks, haze);
  const sweeps: Sweep[] = [];
  const mass = (early?.rings ?? massGeometries(blocks, washes, on(cuts.far))).map((r) => {
    const m = new Mesh(r.geometry, facade.mat);
    m.castShadow = true;
    m.receiveShadow = true;
    sweeps.push(new Sweep(r.balls, [{ mesh: m, at: r.at }]));
    return m;
  });
  const signLight = signWashes(washes, haze, facade.u.night);
  return {
    sweeps,
    mass,
    signLight,
    ground: land(kit),
    steam: steam ? [steam.mesh] : [],
    steamU: steam?.u ?? steamUniforms(),
  };
}

interface TowerParts {
  cuts: detailTypes.CityCuts;
  early: Massing | null;
  kit: kitTypes.Kit;
  facade: ReturnType<typeof facadeMaterial> | ReturnType<typeof lowFacadeMaterial>;
}

/** The cars, moving and parked, and the signals' lamps. */
function addTraffic(
  { scene, traffic, carLight, haze }: CityBase,
  cuts: detailTypes.CityCuts,
  lamps: readonly streetTypes.SignalLamp[],
): { fleet: Fleet; signals: Signals } {
  const capped = cuts.fleet ? { scale: LOW_FLEET, models: 1 } : {};
  const fleet = new Fleet(traffic, parked(), { light: carLight, haze, ...capped });
  const signals = new Signals(lamps);
  scene.add(fleet.group, signals.mesh);
  return { fleet, signals };
}

/** The sky round the camera, and its small copy the environment sees. */
function addSky({ scene, envScene }: CityBase, low: boolean): { sky: threeTypes.ShaderMaterial; dome: Mesh } {
  const sky = skyMaterial(low),
    dome = skyDome(sky, 15_000);
  scene.add(dome);
  envScene.add(skyDome(sky, 100));
  return { sky, dome };
}

/** The lamps' pools on the ground, the street canyon's shade, the haze on every material in place of fog. */
function patchMaterials({ scene, lampLight, haze }: CityBase, k: kitTypes.Kit, palette: threeTypes.Material[]): void {
  for (const m of [k.asphalt, k.paving, k.kerb]) {
    withLampLight(m, lampLight);
  }
  for (const m of [k.asphalt, k.paving, k.kerb, k.paint, k.yellow, ...palette]) {
    withCanyon(m);
  }
  scene.traverse((o) => {
    for (const m of materialsOf(o)) {
      withHaze(m, haze);
    }
  });
}

/** The lights: the sun (its shadow over the near blocks), our tower's light thrown back, the lamps the window looks at. */
function addLights({ scene, sun, bounce, moon }: CityBase, lampAt: readonly Vector3[]): PointLight[] {
  sun.shadow.camera.near = 10;
  sun.shadow.camera.far = 3200;
  Object.assign(sun.shadow.camera, { left: -SHADOW_HALF, right: SHADOW_HALF, top: SHADOW_HALF, bottom: -SHADOW_HALF });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  sun.shadow.autoUpdate = false;
  sun.target.position.copy(SHADOW_AT);
  bounce.position.set(0.15, 0.35, 1).multiplyScalar(300);
  scene.add(sun, sun.target, bounce, moon);
  return lampAt.map((p) => {
    const l = new PointLight(0xff_c9_8a, 0, 45, 2);
    l.position.copy(p);
    scene.add(l);
    return l;
  });
}

/**
 * The city, in steps. Each `yield` names the work that comes next: a caller may give the page a turn there. `early`: the buildings' geometry, if
 * it is built already.
 */
export function* citySteps(base: CityBase, cuts: detailTypes.CityCuts, early: Massing | null): Generator<Step, City> {
  const streets = yield* streetSteps(cuts),
    { kit, ts, still, sweeps, palette, facade } = streets;
  yield { label: 'Raising the towers', share: 0.4 };
  const towers = raiseTowers(base, { cuts, early, kit, facade });
  const { mass, ground, steam, signLight } = towers;
  sweeps.push(...towers.sweeps);
  base.scene.add(still, ...mass, ground, ...steam, signLight);
  yield { label: 'Planting the trees', share: 0.7 };
  const plants = plantTrees(ts, kit, on(cuts.trees));
  sweeps.push(...plants.sweeps);
  base.scene.add(...plants.meshes);
  yield { label: 'Painting the sky', share: 0.9 };
  const traffic = addTraffic(base, cuts, streets.signals),
    sky = addSky(base, cuts.sky);
  const disposables = [facade.mat, ...[signLight, ...steam].flatMap((m) => materialsOf(m)), ...palette];
  patchMaterials(base, kit, palette);
  // (`?debug` layers: the streets with the land under them, the buildings, the trees: each hides alone)
  const parts = {
    streets: [still, ground],
    buildings: [...mass],
    trees: [...plants.meshes],
    steam,
    signs: [signLight],
    cars: [traffic.fleet.group, traffic.signals.mesh],
    sky: [sky.dome],
  };
  const lit = { lamps: addLights(base, streets.lampAt), lowLamps: streets.lowLamps };
  const uniforms = { leaf: plants.leaf, facade: facade.u, steam: towers.steamU };
  return { kit, sweeps, ...lit, ...uniforms, ...traffic, ...sky, parts, disposables };
}
