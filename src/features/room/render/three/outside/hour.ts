// The city's light at an hour (`view.ts`): the sky's colours, the sun, the haze and the mist, the lamps and the lit windows.
/* oxlint-disable import/max-dependencies -- the hour sets a value in each part of the city */
import { Color, Vector3 } from 'three';
import type * as threeTypes from 'three';
import { skyAt } from '../../shell/room';
import { daylight, sunDir } from '../roomplan';
import type * as carMaterialTypes from './carMaterial';
import type * as hazeTypes from './haze';
import type * as kitTypes from './kit';
import type * as lamplightTypes from './lamplight';
import type * as leafTypes from './leaf';
import type * as lowfacadeTypes from './lowfacade';
import { GRID } from './plan';
import { EARTH_SHADOW, moonDir } from './sky';
import type * as skyTypes from './sky';
import type * as steamTypes from './steam';
import type * as facadeTypes from './towers/facade';

/** Where the sun's shadow looks (`SHADOW_HALF` round it, `citybuild.ts`). */
export const SHADOW_AT = new Vector3(GRID.av0, 0, -380);

/*
 * The night out here is in the room's units (`nits` in `room3d/consts.ts`: a unit is about 700 cd/m2): the sky's glow, the haze and the mist over a
 * city are a few cd/m2, the moon's light far less, all far below the room's lamps. So at night the room is the picture and the city the dark
 * behind it, its lit windows and signs its brightest parts (`light.md` "Targets": at 23:00 the city is half the room's mean or less).
 */
/** The city's light in the low sky and the haze at night (linear), the haze's density (per m) by day and at night, its fall with height (per m). */
const CITY_GLOW = new Color(0.0062, 0.0036, 0.005),
  HAZE_DAY = 1.5e-4,
  HAZE_NIGHT = 2.4e-4,
  HAZE_FALL = 1 / 320;
/** The low mist at night (`haze.ts`): its colour, lit from below by the streets (linear), and its density at the street (per m). */
const MIST = new Color(0.0105, 0.007, 0.0105),
  MIST_DENSITY = 4e-4;
/** The sky at full night (linear) overhead and low down, a navy the room's own `skyAt` does not need to be. The moon's light at full night. */
const NIGHT_TOP = new Color(0.00035, 0.0007, 0.0032),
  NIGHT_HOR = new Color(0.0011, 0.0014, 0.005),
  MOON = 0.035;
/** The sun's light low down, where it has crossed the most air. */
const SUN_LOW = new Color(1, 0.2, 0.045),
  STEAM_LOW = new Color(0.2, 0.125, 0.1),
  HOR_CLEAR = new Color(0xc2_e7_ff),
  BOUNCE_LATE = new Color(0xff_c4_8f);
/** The haze toward a low sun: the rose over the ember, so the far towers fade rose in front of the fire on the horizon. */
const DUSK_ROSE = new Color(0.56, 0.2, 0.25);

const smooth = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The warm hour's share of the sky at an hour, its bands' brightness as the light goes, how bright the haze is against them. */
const duskShare = (h: number): number =>
  Math.max(smooth(17.2, 18.9, h) * (1 - smooth(20.1, 21.4, h)), smooth(4.7, 5.7, h) * (1 - smooth(6.6, 8, h)));
const duskLight = (h: number): number => 1 - 0.7 * smooth(19, 20.9, h) - 0.65 * (1 - smooth(4.7, 6, h));
const DUSK_HAZE = 0.6;
/**
 * The city's lights at an hour (0 to 1): they come on as its sky darkens, evenly from 17:00 to 20:00 (the room's daylight is still about .76
 * at 18:30, under a purple sky), and go off with the dawn. Each building has its own time in the ramp (`towers/shaderWall.ts`), so they come on one by
 * one: a few at 17:30, about half at 18:30, all by 20:00.
 */
const lightsAt = (h: number): number => (h < 12 ? 1 - smooth(5.2, 7.4, h) : Math.min(1, Math.max(0, (h - 17) / 3)));
/** How much of the soft glow round the lights (`glow.ts`) the picture takes at night. */
const GLOW = 0.2;
/** How far the room's picture in the glass (`mirror.ts`) is lifted at full night: the room is far darker than the screen's exposure shows it. From what share of the night's lights it starts. */
const MIRROR = 65,
  MIRROR_FROM = 0.55;
/**
 * How far west the sun out here stands of the room's at the same hour (radians). The room's own, nearly behind the window through the
 * afternoon, would light the faces the window sees head on, flat. Turned, it rakes them, one face bright and one in shade, the shadows
 * lie across the streets, and it sets in the view.
 */
const SUN_TURN = 0.7;
export const sunOutside = (hour: number): [number, number, number] => {
  const [x, y, z] = sunDir(hour),
    c = Math.cos(SUN_TURN),
    s = Math.sin(SUN_TURN);
  return [x * c - z * s, y, x * s + z * c];
};

/** The haze's uniforms as they stand before the first hour is set. */
export const hazeStart = (): hazeTypes.HazeUniforms => ({
  hzCol: { value: new Color() },
  hzSun: { value: new Color() },
  hzDir: { value: new Vector3(0, 1, 0) },
  hzDensity: { value: HAZE_DAY },
  hzFall: { value: HAZE_FALL },
  hzMist: { value: new Color() },
  hzMistD: { value: 0 },
  hzTime: { value: 0 },
});

/** What an hour's light is set on. `off`: the `?debug` layers that are off. */
export interface LightRig {
  sky: skyTypes.SkyUniforms;
  scene: threeTypes.Scene;
  sun: threeTypes.DirectionalLight;
  bounce: threeTypes.DirectionalLight;
  moon: threeTypes.HemisphereLight;
  haze: hazeTypes.HazeUniforms;
  leaf: leafTypes.LeafUniforms;
  facade: facadeTypes.FacadeUniforms;
  steam: steamTypes.SteamUniforms;
  lamps: readonly threeTypes.PointLight[];
  lowLamps: lowfacadeTypes.LowLamps | null;
  kit: kitTypes.Kit;
  carLight: carMaterialTypes.CarLight;
  lampLight: lamplightTypes.LampUniforms;
  off: ReadonlySet<string>;
}

/** The strengths the window's quad takes at an hour: its glow, and the room in its glass. */
export interface Glass {
  glowK: number;
  mirrorAt: number;
}

/** An hour's numbers, and the colours of the horizon and the sun. */
interface Hour {
  day: number;
  night: number;
  sd: [number, number, number];
  dusk: number;
  duskK: number;
  gone: number;
  up: number;
  hor: Color;
  sunCol: Color;
}

function hourOf(hour: number): Hour {
  const day = daylight(hour),
    night = 1 - day,
    sd = sunOutside(hour),
    lift = 1 + 0.1 * day;
  const dark = smooth(0.6, 1, night),
    gone = Math.min(1, Math.max(0, 1.25 - day * 1.6));
  // the room's table warms its horizon for hours round the warm hour; out here the bands see to that, and until they come the air stays clear
  const clear = smooth(6.4, 8, hour) * (1 - smooth(17.6, 19, hour));
  const hor = new Color(skyAt(hour).hor)
    .lerp(HOR_CLEAR, clear * 0.9)
    .multiplyScalar(lift)
    .lerp(NIGHT_HOR, dark);
  // the sun's light: white overhead, a burning orange low down; gone under the horizon
  const low = 1 - smooth(0.1, 0.75, sd[1]),
    up = smooth(-0.03, 0.12, sd[1]);
  const sunCol = new Color(0xff_f4_e2).lerp(SUN_LOW, low * 0.85);
  return { day, night, sd, dusk: duskShare(hour), duskK: duskLight(hour), gone, up, hor, sunCol };
}

function setSky(u: skyTypes.SkyUniforms, hour: number, h: Hour): void {
  const lift = 1 + 0.1 * h.day,
    dark = smooth(0.6, 1, h.night);
  u.top.value.copy(new Color(skyAt(hour).top).multiplyScalar(lift).lerp(NIGHT_TOP, dark));
  u.hor.value.copy(h.hor);
  u.sunDir.value.set(h.sd[0], h.sd[1], h.sd[2]);
  u.moonDir.value.copy(moonDir(hour));
  u.night.value = h.night;
  u.dusk.value = h.dusk;
  u.duskK.value = h.duskK;
  u.sunCol.value.copy(h.sunCol).multiplyScalar(h.day);
}

function setSunLights(rig: LightRig, hour: number, h: Hour): void {
  const { sun, bounce } = rig;
  sun.color.copy(h.sunCol);
  sun.intensity = 5.6 * h.day * h.up;
  sun.position.set(h.sd[0], h.sd[1], h.sd[2]).multiplyScalar(1600).add(SHADOW_AT);
  // what the sun's side of the city throws back on the walls in its shade: the window sees those all the late afternoon, so more, and warm
  const late = smooth(14.5, 16.5, hour) * (1 - smooth(18.5, 20, hour));
  bounce.color.set(0xff_f1_e2).lerp(BOUNCE_LATE, late);
  bounce.intensity = (0.55 + 0.85 * late) * h.day * h.up;
  rig.moon.intensity = MOON * h.night;
  rig.scene.environmentIntensity = 1;
}

/**
 * The haze: the horizon's colour by day (at the warm hour the sky's own low down, the view's way), the sun's light in it toward the sun, the
 * city's glow at night, the low mist lit by the streets as the lamps come on.
 */
function setHaze(rig: LightRig, h: Hour): void {
  const { sky: u, haze: hz } = rig,
    { sd, hor, sunCol } = h;
  const side = 0.5 - (0.5 * sd[2]) / Math.max(Math.hypot(sd[0], sd[2]), 1e-3);
  const warm = new Color()
    .copy(EARTH_SHADOW)
    .lerp(DUSK_ROSE, side * side)
    .multiplyScalar(h.duskK * DUSK_HAZE);
  u.glow.value.copy(CITY_GLOW).multiplyScalar(h.night);
  hz.hzCol.value.copy(hor).multiplyScalar(0.95).lerp(warm, h.dusk).add(u.glow.value);
  hz.hzSun.value.copy(sunCol).multiplyScalar(0.45 * h.day * h.up);
  hz.hzDir.value.set(sd[0], sd[1], sd[2]);
  hz.hzDensity.value = HAZE_DAY + (HAZE_NIGHT - HAZE_DAY) * h.night;
  const mist = smooth(0.35, 1, h.gone);
  hz.hzMist.value.copy(MIST);
  hz.hzMistD.value = MIST_DENSITY * mist;
  u.mist.value.copy(MIST).multiplyScalar(mist);
  u.ground.value.copy(hor).lerp(new Color(0x4a_52_42), 0.55).multiplyScalar(0.45).lerp(hz.hzCol.value, h.dusk);
}

/** The lamps, the cars' lights and the windows, `lights` on (0 to 1). */
function setLamps(rig: LightRig, h: Hour, lights: number): void {
  for (const l of rig.lamps) {
    l.intensity = 70 * lights;
  }
  if (rig.lowLamps) {
    rig.lowLamps.k.value = 70 * lights;
  }
  for (const n of rig.kit.night) {
    n.mat.emissiveIntensity = n.k * lights;
  }
  const { facade } = rig;
  facade.night.value = lights;
  facade.sun.value.set(h.sd[0], h.sd[1], h.sd[2]);
  facade.sunCol.value.copy(h.sunCol).multiplyScalar(h.day * h.up);
  facade.hor.value.copy(h.hor).lerp(rig.haze.hzCol.value, h.dusk);
}

/** The roofs' steam: the haze's colour with the sun on it, at night the mist's, warm low down from the streets. */
function setSteam({ steam, haze }: LightRig, h: Hour, lights: number): void {
  steam.stCol.value
    .copy(haze.hzCol.value)
    .multiplyScalar(1.2)
    .add(new Color().copy(h.sunCol).multiplyScalar(0.3 * h.day * h.up))
    .lerp(new Color().copy(MIST).multiplyScalar(1.5), lights);
  steam.stLow.value.copy(steam.stCol.value).multiplyScalar(0.72).lerp(STEAM_LOW, lights);
}

/** Set the hour's sky and light on the rig. */
export function lightHour(rig: LightRig, hour: number): Glass {
  const h = hourOf(hour);
  setSky(rig.sky, hour, h);
  setSunLights(rig, hour, h);
  setHaze(rig, h);
  rig.leaf.glow.value.copy(h.sunCol).multiplyScalar(rig.sun.intensity * 0.22);
  // the lamps, the cars' lights and the windows come on as the sky darkens; the room shows in the glass only once the daylight has gone
  const lights = rig.off.has('lights') ? 0 : lightsAt(hour);
  setLamps(rig, h, lights);
  setSteam(rig, h, lights);
  rig.leaf.night.value = lights;
  rig.carLight.night.value = lights;
  rig.lampLight.lampNight.value = lights;
  return {
    glowK: rig.off.has('glow') ? 0 : GLOW * lights * lights,
    mirrorAt: rig.off.has('mirror') ? 0 : MIRROR * smooth(MIRROR_FROM, 1, h.gone),
  };
}
