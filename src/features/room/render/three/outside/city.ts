// The land round the city (`view.ts` sees it past the last blocks): flat and grey under the city's edge, suburbs and fields beyond, hills
// rising from five kilometres to wooded ridges at nine to eleven, hazed by the fog. One mesh in vertex colours. Over the haze the far land takes
// the air's colour by distance and height (`AIR`): each nearer ridge stands as a shape, its foot pale, and the last fades into the sky.
import { BufferGeometry, Color, Float32BufferAttribute, Mesh, ShaderMaterial } from 'three';
import type * as threeTypes from 'three';
import type { Kit } from './kit';
import { isSkyUniforms } from './sky';
import type * as skyTypes from './sky';

const smooth = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * The air over the far land (aerial perspective), on top of the haze (`haze.ts`, whose uniforms it reads): from the hills' feet it takes the
 * haze's colour by distance, less on the high ridges, so each ridge stands as a shape. Its colour is the sky's own just over the horizon
 * (`sky.ts`: the haze's, going to the zenith's with height, except in the warm hour), so the last ridge fades into the sky behind it.
 */
const AIR = /* glsl */ `{
  vec3 airR = vHzW - cameraPosition, airV = normalize(airR);
  float far = smoothstep(4500.0, 12000.0, length(airR.xz)), air = far * (0.97 - 0.6 * (1.0 - far) * smoothstep(60.0, 420.0, vHzW.y));
  vec3 airC = mix(hzCol, airTop, pow(clamp(airV.y, 0.0, 1.0), 0.3) * (1.0 - airDusk)) + hzSun * pow(max(dot(airV, hzDir), 0.0), 8.0);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, airC, air);
}`;

/** The sky's uniforms, from the dome in the scene (null if it has none). */
function skyIn(scene: threeTypes.Object3D): skyTypes.SkyUniforms | null {
  let u: skyTypes.SkyUniforms | null = null;
  scene.traverse((o) => {
    if (!u && o instanceof Mesh && o.material instanceof ShaderMaterial && isSkyUniforms(o.material.uniforms)) {
      u = o.material.uniforms;
    }
  });
  return u;
}

/** The heightfield's steps round the view (`A`) and out from it (`R`), and its half angle. */
const A = 160,
  R = 56,
  SPREAD = 1.75;

const hash = (i: number, j: number): number => {
  const v = Math.sin(i * 127.1 + j * 311.7) * 43_758.5453;
  return v - Math.floor(v);
};

const noise = (x: number, y: number): number => {
  const i = Math.floor(x),
    j = Math.floor(y),
    fx = x - i,
    fy = y - j,
    u = fx * fx * (3 - 2 * fx),
    v = fy * fy * (3 - 2 * fy);
  return (
    (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v
  );
};

const fbm = (x: number, y: number): number =>
  noise(x, y) * 0.55 + noise(x * 2.1, y * 2.1) * 0.28 + noise(x * 4.3, y * 4.3) * 0.17;

const CITY = new Color(0x5d_60_64),
  SUBURB = new Color(0x6f_73_69),
  FIELD = [new Color(0x66_75_5a), new Color(0x71_7c_64), new Color(0x5a_6f_52)],
  WOOD = new Color(0x3d_56_36),
  HIGH = new Color(0x56_66_4f);

/** The land's colour `rad` out, at the noise's (px, py). */
function landColour(rad: number, px: number, py: number): Color {
  const patch = FIELD[Math.floor(hash(Math.floor(px * 3), Math.floor(py * 6)) * 3)] ?? WOOD;
  const c =
    rad < 4800
      ? CITY.clone().lerp(SUBURB, smooth(3800, 4800, rad))
      : patch.clone().lerp(WOOD, smooth(0.45, 0.65, fbm(px * 2, py * 2)) * 0.8 + smooth(5600, 8000, rad) * 0.5);
  if (rad < 5800) {
    c.lerp(SUBURB, 1 - smooth(4800, 5800, rad));
  }
  if (rad > 8000) {
    c.lerp(HIGH, smooth(8000, 11_000, rad) * 0.6);
  }
  return c;
}

/** The heightfield's mesh data, with its normals. */
function heightfield(): BufferGeometry {
  const pos: number[] = [],
    col: number[] = [],
    idx: number[] = [];
  for (let j = 0; j <= R; j++) {
    const rad = 3000 * (12_000 / 3000) ** (j / R);
    for (let i = 0; i <= A; i++) {
      const a = Math.PI - SPREAD + (2 * SPREAD * i) / A,
        x = Math.sin(a) * rad,
        z = Math.cos(a) * rad,
        px = a * 9,
        py = rad / 1400;
      const hill =
        smooth(5600, 8500, rad) * (120 + 380 * fbm(px * 0.7, py * 0.6)) +
        smooth(8500, 11_000, rad) * 200 * fbm(px * 1.3 + 5, py);
      pos.push(x, hill - 0.3, z);
      const c = landColour(rad, px, py);
      col.push(c.r, c.g, c.b);
    }
  }
  for (let j = 0; j < R; j++) {
    for (let i = 0; i < A; i++) {
      const a = j * (A + 1) + i,
        b = a + A + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** The land: a polar heightfield round the view, from the city's edge out to 11 km, coloured by height and patch. */
export function land(k: Kit): Mesh {
  // after the haze (`withHaze` runs this first, then puts its own lines in place of the includes, ahead of these); with no sky, the haze's colour
  const mesh = new Mesh(heightfield(), k.land),
    airTop = { value: new Color() },
    airDusk = { value: 1 };
  let sky: skyTypes.SkyUniforms | null | undefined;
  k.land.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { airTop, airDusk });
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <fog_pars_fragment>',
        '#include <fog_pars_fragment>\nuniform vec3 airTop;\nuniform float airDusk;',
      )
      .replace('#include <fog_fragment>', `#include <fog_fragment>\n${AIR}`);
  };
  k.land.customProgramCacheKey = () => 'land-air';
  mesh.onBeforeRender = (_r, scene) => {
    if (sky === undefined) {
      sky = skyIn(scene);
    }
    if (sky) {
      airTop.value.copy(sky.top.value);
      airDusk.value = sky.dusk.value;
    }
  };
  return mesh;
}
