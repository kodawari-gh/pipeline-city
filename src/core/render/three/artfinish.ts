// The finish of a sheet of 2D art in the 3D world (`artlod.ts`): its material, whose maps come from the art's own colours in the shader.
import { CanvasTexture, MeshStandardMaterial, NoColorSpace } from 'three';
import type * as threeTypes from 'three';

/**
 * How a sheet of art is finished (`artMaterial`). The material maps come from the art's own colours, per pixel in the shader, so every level and
 * tile gets them for free: warm colours (the gold pins, the copper, the plated pads) turn to metal, pale grey ink (silkscreen, names) is matte, the
 * rest has the solder mask's gloss, and the brightness is a height (traces, pads and ink stand off the mask and catch the light at their edges).
 */
export interface Finish {
  /** Roughness of the plain surface (the mask). */
  gloss: number;
  /** How far warm colours turn to metal (0 to 1). */
  metal: number;
  /** Bump strength of the brightness as a height. */
  bump: number;
  /** How much the art lights itself, so a dark board still reads inside a dim case (metal never glows). */
  glow: number;
  /** Strength of the metal's reflections. */
  shine: number;
  /** How much the lights' diffuse falls on it (1: fully; less keeps a self-lit drawing near its own colours under the case's lamps). */
  lit: number;
}

export const FINISH = {
  /** A board or a card: glossy mask, gold and copper, raised traces. */
  board: { gloss: 0.3, metal: 1, bump: 2.2, glow: 0.05, shine: 1.5, lit: 1 },
  /** A card: its board with the die drawn on it, between the two. */
  card: { gloss: 0.36, metal: 0.7, bump: 1.6, glow: 0.1, shine: 1.4, lit: 1 },
  /** A die: the floorplan's own colours (the 2D die view's dark field and its neon), lit only a little; the bond pads and wires shine. */
  die: { gloss: 0.42, metal: 0.4, bump: 1.2, glow: 0.4, shine: 1.2, lit: 0.4 },
} satisfies Record<string, Finish>;

/**
 * The finish's shader helpers: the colour tests read an sRGB-ish value (hue, saturation, brightness the way the art was drawn); the height is the
 * brightness of the texel as drawn (the texture holds the sRGB values: `rawSrgb`).
 */
const ART_GLSL = /* glsl */ `
uniform float artGloss;
uniform float artMetal;
uniform float artShine;
uniform float artLit;
float artMetalK = 0.0;
vec3 artSrgb(vec3 c) { return pow(max(c, vec3(0.0)), vec3(1.0 / 2.2)); }
float artHeight(vec4 t) { return dot(t.rgb, vec3(0.299, 0.587, 0.114)) * step(0.4, t.a); }
`;

/**
 * A canvas texture that keeps the canvas's sRGB values as they are (an RGBA8 texture, no colour space), for a material that decodes them in its
 * shader (`DECODE_SRGB`). A canvas copied into an sRGB texture (SRGB8_ALPHA8) takes the browser's slow path: on ANGLE's D3D11 each 2048 px tile
 * held the GPU for 200 to 300 ms.
 */
export function rawSrgb(cv: HTMLCanvasElement): CanvasTexture {
  const t = new CanvasTexture(cv);
  t.colorSpace = NoColorSpace;
  return t;
}

/** The defines that decode a `rawSrgb` map (and emissive map) to linear in the shader, as three does for a video. */
export const DECODE_SRGB = { DECODE_VIDEO_TEXTURE: '', DECODE_VIDEO_TEXTURE_EMISSIVE: '' };

/** The surface's part of the finish: the brightness as a height, the metal and the roughness from the art's colours. */
function patchSurface(src: string): string {
  return (
    src
      .replace('#include <bumpmap_pars_fragment>', `${ART_GLSL}\n#include <bumpmap_pars_fragment>`)
      // the height is the brightness, not the red channel
      .replaceAll(/texture2D\( bumpMap, (?<uv>[^)]+) \)\.x/gu, 'artHeight( texture2D( bumpMap, $<uv> ) )')
      // far out a screen pixel covers many texels: the relief fades out there (it would only shimmer), and is whole from one texel per pixel in
      .replace(
        'return vec2( dBx, dBy );',
        'float tpp = length( dSTdx * vec2( textureSize( bumpMap, 0 ) ) ) + 1e-4;\n\t\treturn vec2( dBx, dBy ) * clamp( 1.5 / tpp - 0.5, 0.0, 1.0 );',
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
      {
        vec3 s = artSrgb(diffuseColor.rgb);
        float mx = max(s.r, max(s.g, s.b)), mn = min(s.r, min(s.g, s.b)), sat = mx > 0.0 ? (mx - mn) / mx : 0.0;
        // gold, copper, amber: red over blue, green close behind red (magenta and red are not metal), and bright enough
        float warm = smoothstep(0.02, 0.12, s.r - s.b) * (1.0 - smoothstep(0.25, 0.45, s.r - s.g)) * smoothstep(0.12, 0.3, mx);
        artMetalK = warm * artMetal;
        float ink = (1.0 - smoothstep(0.1, 0.35, sat)) * smoothstep(0.3, 0.6, mx);
        metalnessFactor = artMetalK;
        roughnessFactor = mix(mix(artGloss, 0.62, ink), 0.38, artMetalK);
      }`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= 1.0 - artMetalK;',
      )
  );
}

/** The light's part of the finish: what the metal and the mask take from the environment and the lamps. */
function patchLights(src: string): string {
  return (
    src
      // the environment lifts the mask little (it stays dark and glossy) and the metal a lot (gold and copper read as metal, not paint)
      // (capped under the bloom's threshold: a field of gold pins seen face-on would glow like a lamp)
      .replace(
        '#include <lights_fragment_maps>',
        '#include <lights_fragment_maps>\niblIrradiance *= 0.45;\nradiance = min( radiance * mix(0.25, artShine, artMetalK), vec3( 0.8 ) );',
      )
      // a lamp's highlight would wash the whole mask grey when it faces the camera: the mask keeps a faint sheen, the metal its glint
      .replace(
        '#include <lights_fragment_end>',
        '#include <lights_fragment_end>\nreflectedLight.directSpecular *= mix(0.3, 0.45, artMetalK);\nreflectedLight.directDiffuse *= artLit;\nreflectedLight.indirectDiffuse *= artLit;',
      )
  );
}

/**
 * The material of a sheet of art: `map` is the art (`rawSrgb`), the finish comes from its colours (see `Finish`). It reflects the scene's
 * environment (the room's probe), as the rest of the machine does.
 */
export function artMaterial(map: threeTypes.Texture, f: Finish, level = 0): MeshStandardMaterial {
  const m = new MeshStandardMaterial({
    map,
    bumpMap: map,
    bumpScale: f.bump,
    roughness: 1,
    metalness: 0,
    alphaTest: 0.4,
    alphaToCoverage: true,
    emissive: f.glow ? 0xff_ff_ff : 0x00_00_00,
    emissiveMap: f.glow ? map : null,
    emissiveIntensity: f.glow,
    // each level sits a hair above the one under it
    polygonOffset: true,
    polygonOffsetFactor: -1 - level,
    polygonOffsetUnits: -2 - 2 * level,
  });
  m.defines = { ...DECODE_SRGB };
  m.onBeforeCompile = (sh) => {
    sh.uniforms['artGloss'] = { value: f.gloss };
    sh.uniforms['artMetal'] = { value: f.metal };
    sh.uniforms['artShine'] = { value: f.shine };
    sh.uniforms['artLit'] = { value: f.lit };
    sh.fragmentShader = patchLights(patchSurface(sh.fragmentShader));
  };
  m.customProgramCacheKey = () => 'art-finish';
  return m;
}
