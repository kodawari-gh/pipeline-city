// The leaves' shading (`trees.ts` plants the crowns it lights): the material's patches for the wind, the clumps and the light.
import { Color, Vector3 } from 'three';
import type * as threeTypes from 'three';

/** The leaves' wind and their light: the clock (s), the sun's direction in the camera's frame, the sunlight they let through, the street's light at night (0 to 1). */
export interface LeafUniforms {
  time: { value: number };
  sunView: { value: Vector3 };
  glow: { value: Color };
  night: { value: number };
}

const VERTEX_COMMON =
  '#include <common>\nattribute vec2 wind;\nattribute vec3 lump;\nuniform float leafTime;\nvarying vec3 vLeafP;\nvarying vec3 vLeafN;';

const VERTEX_SWAY = `#include <begin_vertex>
        vLeafP = position;
        vLeafN = normalMatrix * lump;
        float sway = sin(leafTime * 1.3 + wind.y) * 0.7 + sin(leafTime * 3.1 + wind.y * 2.7) * 0.3;
        transformed += vec3(0.8, 0.2, 0.55) * sway * wind.x;`;

const FRAGMENT_COMMON = `#include <common>
uniform vec3 leafSun;
uniform vec3 leafGlow;
uniform float leafNight;
varying vec3 vLeafP;
varying vec3 vLeafN;
float leafHash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float leafNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(leafHash(i), leafHash(i + vec3(1.0, 0.0, 0.0)), f.x), mix(leafHash(i + vec3(0.0, 1.0, 0.0)), leafHash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
    mix(mix(leafHash(i + vec3(0.0, 0.0, 1.0)), leafHash(i + vec3(1.0, 0.0, 1.0)), f.x), mix(leafHash(i + vec3(0.0, 1.0, 1.0)), leafHash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z);
}`;

const FRAGMENT_CLUMPS = `#include <color_fragment>
        float leafPx = length(fwidth(vLeafP));
        float leafA = 1.0 - smoothstep(0.3, 1.0, leafPx), leafB = 1.0 - smoothstep(0.07, 0.28, leafPx);
        vec3 leafQ1 = vLeafP * 1.1, leafQ2 = vLeafP * 3.7 + 11.0;
        float leafN1 = leafNoise(leafQ1), leafN2 = leafNoise(leafQ2), leafN3 = leafNoise(vLeafP * 11.0 + 5.0);
        float leafV = mix(0.5, leafN1, leafA) * 0.45 + mix(0.5, leafN2, leafA) * 0.35 + mix(0.5, leafN3, leafB) * 0.2;
        diffuseColor.rgb *= mix(vec3(0.6, 0.66, 0.78), vec3(1.42, 1.32, 1.0), smoothstep(0.3, 0.7, leafV));
        if ((leafN2 * 0.6 + leafN3 * 0.4) < smoothstep(0.42, 0.95, 1.0 - abs(dot(normalize(vLeafN), normalize(vViewPosition)))) * 0.8 * leafA) discard;`;

const FRAGMENT_NORMAL = `#include <normal_fragment_begin>
        normal = normalize(vNormal);
        nonPerturbedNormal = normal;
        if (leafA > 0.001) {
          vec3 leafG = vec3(leafNoise(leafQ1 + vec3(0.25, 0.0, 0.0)) - leafN1, leafNoise(leafQ1 + vec3(0.0, 0.25, 0.0)) - leafN1, leafNoise(leafQ1 + vec3(0.0, 0.0, 0.25)) - leafN1)
            + vec3(leafNoise(leafQ2 + vec3(0.25, 0.0, 0.0)) - leafN2, leafNoise(leafQ2 + vec3(0.0, 0.25, 0.0)) - leafN2, leafNoise(leafQ2 + vec3(0.0, 0.0, 0.25)) - leafN2);
          normal = normalize(normal - mat3(viewMatrix) * leafG * 2.2 * leafA);
        }`;

// a crown is no mirror: the sun's glint off its cards, seen against the light, would frost it white
const FRAGMENT_MATTE = 'reflectedLight.directSpecular *= 0.15;\n#include <aomap_fragment>';

const FRAGMENT_LIGHT = `
        float through = max(0.0, -dot(normal, leafSun)) * (0.3 + 0.7 * pow(max(dot(normalize(-vViewPosition), leafSun), 0.0), 2.0));
        outgoingLight += diffuseColor.rgb * leafGlow * through;
        float upward = dot(normal, normalize(mat3(viewMatrix) * vec3(0.0, 1.0, 0.0)));
        outgoingLight += diffuseColor.rgb * leafNight * mix(vec3(0.95, 0.62, 0.38), vec3(0.14, 0.16, 0.26), smoothstep(-0.7, 0.5, upward));
        #include <opaque_fragment>`;

/**
 * The leaf material's own shading: the lumps keep the crown's bent normals (the normal map's chunk would take the face's), the wind sways
 * them (more toward the crown's top), and the sun behind them shines through: the side of a crown away from the sun glows green, the more
 * as the eye looks toward the sun; the sun's glint off the leaves is kept faint. Noise fixed to the tree makes its clumps of leaves: their
 * colour (the outer ones yellower, the deep ones bluer), a tilt of the normal, and bites out of a lump's outline, where it turns away from
 * the eye. Each scale fades to its average where a pixel covers it, so a far tree stays clean. At night the street's lamps light a crown from
 * under and the city's glow its top, so it stays a soft mass and not a black hole in the view.
 */
export function leafShader(m: threeTypes.MeshStandardMaterial): LeafUniforms {
  const u: LeafUniforms = {
    time: { value: 0 },
    sunView: { value: new Vector3(0, 1, 0) },
    glow: { value: new Color(0, 0, 0) },
    night: { value: 0 },
  };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { leafTime: u.time, leafSun: u.sunView, leafGlow: u.glow, leafNight: u.night });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', VERTEX_COMMON)
      .replace('#include <begin_vertex>', VERTEX_SWAY);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', FRAGMENT_COMMON)
      .replace('#include <color_fragment>', FRAGMENT_CLUMPS)
      .replace('#include <normal_fragment_begin>', FRAGMENT_NORMAL)
      .replace('#include <aomap_fragment>', FRAGMENT_MATTE)
      .replace('#include <opaque_fragment>', FRAGMENT_LIGHT);
  };
  m.customProgramCacheKey = () => 'outside-leaf';
  return u;
}
