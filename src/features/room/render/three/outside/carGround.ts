// What the cars (`cars.ts`) put on the road: under each its soft shadow; at night the pool of a moving car's head lamps ahead of it, the red
// of its tail lamps behind.
import {
  AdditiveBlending,
  BoxGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Float32BufferAttribute,
  InstancedMesh,
  ShaderMaterial,
} from 'three';
import type * as threeTypes from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { fleetMesh, floats, must, turned } from './carInstances';
import type { CarLight } from './carMaterial';
import { HAZE_FN } from './haze';
import type * as hazeTypes from './haze';
import type * as planTypes from './plan';

/** The lights on the road: ahead of a car the pool of its head lamps, behind it the red of its tail lamps, dimmed by the haze. */
const POOL_VERT = /* glsl */ `
attribute float kind;
attribute vec2 lit;
varying vec2 vUv;
varying float vKind;
varying vec2 vLit;
varying vec3 vW;
void main() {
  vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vW = w.xyz; vUv = uv; vKind = kind; vLit = lit;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const POOL_FRAG = /* glsl */ `
uniform float night;
varying vec2 vUv;
varying float vKind;
varying vec2 vLit;
varying vec3 vW;
${HAZE_FN}
void main() {
  float a, across = abs(vUv.y - 0.5) * 2.0, t = clamp(vUv.x, 0.0, 1.0), r = 1.0 - t;
  vec3 c;
  if (vKind < 0.5) {
    // the beam widens from the lamps and fades ahead; brightest a few metres out, where it meets the road, soft at every edge
    float spread = mix(0.35, 1.0, t), q = (t - 0.2) / mix(0.12, 0.45, step(0.2, t));
    a = exp(-across * across / (spread * spread) * 3.0) * exp(-q * q) * r;
    c = vec3(1.0, 0.9, 0.76) * 0.22 * vLit.x;
  } else {
    a = exp(-across * across * 3.0) * r * r * r;
    c = vec3(1.0, 0.06, 0.02) * (0.2 * vLit.x + 0.5 * vLit.y);
  }
  gl_FragColor = vec4(c * a * night * (1.0 - hzFog(vW)), 1.0);
}`;

/** One pool's quad flat on the road: from `x0` to `x1` along the car, `w` to each side, of a kind (0 head lamps, 1 tail lamps). */
function quad([x0, x1]: readonly [number, number], w: number, kind: number): threeTypes.BufferGeometry {
  const pos = [x0, 0, -w, x1, 0, -w, x1, 0, w, x0, 0, -w, x1, 0, w, x0, 0, w].map((v, i) => (i % 3 === 1 ? 0.04 : v));
  const uv = [0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1];
  const g = new BoxGeometry().toNonIndexed();
  for (const n of Object.keys(g.attributes)) {
    g.deleteAttribute(n);
  }
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  const up = Array.from({ length: 18 }, (_, i) => (i % 3 === 1 ? 1 : 0));
  g.setAttribute('normal', new Float32BufferAttribute(up, 3));
  const kinds = Array.from({ length: 6 }, () => kind);
  return g.setAttribute('kind', new Float32BufferAttribute(kinds, 1));
}

/** The pools' geometry in a car's frame (a car of 4.5 m): the head lamps' cone ahead, the tail lamps' glow behind, a little over the road. */
const poolGeometry = (): threeTypes.BufferGeometry =>
  must(mergeGeometries([quad([2, 17], 2.6, 0), quad([-2.2, -5.2], 1.3, 1)]));

/** The soft shadow under a car: dark under its middle, fading out past its sides. */
const SHADE_FRAG = /* glsl */ `
varying vec2 vUv;
varying vec3 vW;
${HAZE_FN}
void main() {
  vec2 d = abs(vUv - 0.5) * 2.0;
  float a = (1.0 - smoothstep(0.55, 1.0, d.x)) * (1.0 - smoothstep(0.45, 1.0, d.y)) * 0.6;
  gl_FragColor = vec4(0.0, 0.0, 0.0, a * (1.0 - hzFog(vW)));
}`;
const SHADE_VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vW;
void main() {
  vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vW = w.xyz; vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

function shadeGeometry(): threeTypes.BufferGeometry {
  const g = new BoxGeometry(1, 1, 1).toNonIndexed();
  for (const n of Object.keys(g.attributes)) {
    g.deleteAttribute(n);
  }
  const x = 2.9,
    z = 1.25,
    y = 0.03;
  g.setAttribute(
    'position',
    new Float32BufferAttribute([-x, y, -z, x, y, -z, x, y, z, -x, y, -z, x, y, z, -x, y, z], 3),
  );
  g.setAttribute('uv', new Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], 2));
  return g;
}

/** What the road's meshes take: the cars' light, the haze, how many cars move, and the parked ones. */
export interface RoadSpec {
  light: CarLight;
  haze: hazeTypes.HazeUniforms;
  moving: number;
  parked: readonly planTypes.Car[];
}

export interface Road {
  pools: InstancedMesh;
  poolMat: ShaderMaterial;
  shades: InstancedMesh;
  shadeMat: ShaderMaterial;
}

/** The pools of light of the moving cars, and the shadows under every car: the parked cars' first, where they stand; the moving ones' after them, each draw. */
export function road({ light, haze, moving, parked }: RoadSpec): Road {
  const poolMat = new ShaderMaterial({
    vertexShader: POOL_VERT,
    fragmentShader: POOL_FRAG,
    uniforms: { night: light.night, ...haze },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
  });
  const pools = fleetMesh(poolGeometry(), poolMat, moving);
  pools.instanceColor = null;
  const shadeMat = new ShaderMaterial({
    vertexShader: SHADE_VERT,
    fragmentShader: SHADE_FRAG,
    uniforms: { ...haze },
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
  });
  const shades = new InstancedMesh(shadeGeometry(), shadeMat, moving + parked.length);
  shades.frustumCulled = false;
  const sa = floats(shades.instanceMatrix);
  for (const [i, { x, z, rot }] of parked.entries()) {
    turned(sa, i, { x, z, c: Math.cos(rot), s: Math.sin(rot) });
  }
  shades.count = parked.length;
  shades.instanceMatrix.setUsage(DynamicDrawUsage);
  pools.renderOrder = 1;
  shades.renderOrder = 1;
  return { pools, poolMat, shades, shadeMat };
}
