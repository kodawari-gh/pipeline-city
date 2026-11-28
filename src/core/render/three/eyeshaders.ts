// The shaders of the eye's local adaptation (localeye.ts), the sizes of its grid, and the tone mapping functions they pick from.
import {
  ACESFilmicToneMapping,
  AgXToneMapping,
  CineonToneMapping,
  CustomToneMapping,
  LinearToneMapping,
  NeutralToneMapping,
  ReinhardToneMapping,
} from 'three';
import type * as threeTypes from 'three';

/** A grid cell's side (pixels), the picture's step down before the grid (each grid cell reads `CELL / DOWN` squared of its pixels). */
export const CELL = 32,
  DOWN = 4;
/** The grid's bins: one a stop, from `LO` (2^-18, a black) to `LO + BINS - 1` (2^5, a bulb). */
const LO = -18;
export const BINS = 24;
/** The share of its colour a pixel loses when the eye lifts it by `CALM_STOPS` stops or more (less below, in proportion). */
const CALM = 0.4,
  CALM_STOPS = 4;

/**
 * A look the picture takes before the eye sees it, in the scene's light (the room's grade, `postchain.ts`): GLSL that defines
 * `vec3 look(vec3 c, vec2 uv)` for a pixel of colour `c` at `uv`, and its uniforms.
 */
export interface Look {
  glsl: string;
  uniforms: Record<string, threeTypes.IUniform>;
}
export const SAME: Look = { glsl: /* glsl */ `vec3 look(vec3 c, vec2 uv) { return c; }`, uniforms: {} };

export const VERT = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const LUM = /* glsl */ `dot(c.rgb, vec3(0.2126, 0.7152, 0.0722))`;
const f = (n: number) => n.toFixed(1);

// the picture's log luminance at a quarter of its size: four taps, each the mean of four pixels. The picture is the one after the look: each
// texel takes it at its own middle (as a pass of its own over the picture did), then the four round a tap mix as the GPU's linear filter mixes them.
export const downFrag = (look: Look): string => /* glsl */ `
uniform sampler2D tDiffuse;
uniform vec2 px;
varying vec2 vUv;
${look.glsl}
vec3 seen(ivec2 t, ivec2 n) { t = clamp(t, ivec2(0), n - 1); return look(texelFetch(tDiffuse, t, 0).rgb, (vec2(t) + 0.5) / vec2(n)); }
float l(vec2 o) {
  ivec2 n = textureSize(tDiffuse, 0);
  vec2 q = (vUv + o * px) * vec2(n) - 0.5, w = fract(q);
  ivec2 t = ivec2(floor(q));
  vec3 c = mix(mix(seen(t, n), seen(t + ivec2(1, 0), n), w.x), mix(seen(t + ivec2(0, 1), n), seen(t + ivec2(1, 1), n), w.x), w.y);
  return ${LUM};
}
void main() {
  float m = 0.25 * (l(vec2(-1.0, -1.0)) + l(vec2(1.0, -1.0)) + l(vec2(-1.0, 1.0)) + l(vec2(1.0, 1.0)));
  gl_FragColor = vec4(log2(max(m, 1e-7)), 0.0, 0.0, 1.0);
}`;

// a grid texel (its cell, its bin): the sum of its cell's log luminances, each weighed by how near it is to the bin, and the sum of the weights,
// both over the cell's texel count (the targets are half floats: a plain sum would overflow in the blur)
export const GRID_FRAG = /* glsl */ `
uniform sampler2D tLum;
uniform vec2 lumSize;
uniform float gx;
void main() {
  float tx = floor(gl_FragCoord.x), z = floor(tx / gx), cx = tx - z * gx, cy = floor(gl_FragCoord.y);
  float sl = 0.0, sw = 0.0;
  for (int j = 0; j < ${CELL / DOWN}; j++) for (int i = 0; i < ${CELL / DOWN}; i++) {
    vec2 t = vec2(cx, cy) * ${f(CELL / DOWN)} + vec2(float(i), float(j)) + 0.5;
    if (t.x > lumSize.x || t.y > lumSize.y) continue;
    float l = texture2D(tLum, t / lumSize).r, b = clamp(l - ${f(LO)}, 0.0, ${f(BINS - 1)});
    float w = max(0.0, 1.0 - abs(b - z));
    sl += w * l; sw += w;
  }
  gl_FragColor = vec4(vec2(sl, sw) / ${f((CELL / DOWN) ** 2)}, 0.0, 1.0);
}`;

// the grid blurred: five cells each way across the picture (1 4 6 4 1), three bins (1 2 1)
export const BLUR_FRAG = /* glsl */ `
uniform sampler2D tGrid;
uniform vec2 grid;
float g(int i) { return i == 0 ? 6.0 : (i == 1 || i == -1) ? 4.0 : 1.0; }
void main() {
  float tx = floor(gl_FragCoord.x), z = floor(tx / grid.x), cx = tx - z * grid.x, cy = floor(gl_FragCoord.y);
  vec2 s = vec2(0.0);
  for (int k = -1; k <= 1; k++) for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
    float zz = clamp(z + float(k), 0.0, ${f(BINS - 1)}), xx = clamp(cx + float(i), 0.0, grid.x - 1.0), yy = clamp(cy + float(j), 0.0, grid.y - 1.0);
    float w = (k == 0 ? 2.0 : 1.0) * g(i) * g(j);
    s += w * texture2D(tGrid, (vec2(xx + zz * grid.x, yy) + 0.5) / vec2(grid.x * ${f(BINS)}, grid.y)).rg;
  }
  gl_FragColor = vec4(s / 1024.0, 0.0, 1.0);
}`;

// each pixel, to the screen: the look; then its base from the grid (its own bin, between the cells' middles and the two nearest bins; its own
// luminance where the bin is near empty) and the lift (`lift` in localeye.ts), while the eye is on; then the tone mapping and the colour space,
// as three's OutputShader (`TONE`: the renderer's tone mapping function, `SRGB_TRANSFER`: an sRGB screen). A raw shader: the program is the same
// whether it draws to a target or to the screen, so `startPrograms` (`compile.ts`) links the one the screen will use.
export const finishFrag = (look: Look): string => /* glsl */ `
precision highp float;
uniform sampler2D tDiffuse;
uniform sampler2D tGrid;
uniform vec2 size;
uniform vec2 grid;
uniform float midLog;
uniform float strength;
uniform vec4 keep;
#include <tonemapping_pars_fragment>
#include <colorspace_pars_fragment>
${look.glsl}
varying vec2 vUv;
// interleaved gradient noise: a fixed pattern over the pixels, no time term (it never flickers)
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
vec2 at(float u, float v, float z) { return texture2D(tGrid, vec2((u + z * grid.x) / (grid.x * ${f(BINS)}), v)).rg; }
void main() {
  vec4 c = texture2D(tDiffuse, vUv);
  c.rgb = look(c.rgb, vUv);
  if (strength > 0.0) {
    float l = log2(max(${LUM}, 1e-7)), b = clamp(l - ${f(LO)}, 0.0, ${f(BINS - 1)}), z0 = floor(b), z1 = min(z0 + 1.0, ${f(BINS - 1)});
    float u = clamp(vUv.x * size.x / ${f(CELL)}, 0.5, grid.x - 0.5), v = clamp(vUv.y * size.y / ${f(CELL)}, 0.5, grid.y - 0.5) / grid.y;
    vec2 s = mix(at(u, v, z0), at(u, v, z1), b - z0);
    float base = (s.x + 1e-4 * l) / (s.y + 1e-4), d = base - midLog;
    float up = clamp(-d * (1.0 - (d < 0.0 ? keep.x : keep.y)), -keep.w, keep.z);
    c.rgb *= exp2(up * strength);
    // a lifted shadow keeps its colour's ratio, and a ratio that was a faint tint in the dark shows as a strong colour (a grey cage under the
    // sky reads baby blue). The eye sees less colour in the dark: the lift takes a share of the colour away, most at ${f(CALM_STOPS)} stops up
    float y = ${LUM};
    c.rgb = mix(vec3(y), c.rgb, 1.0 - ${CALM.toFixed(2)} * clamp(up * strength / ${f(CALM_STOPS)}, 0.0, 1.0));
  }
  gl_FragColor = c;
  #ifdef TONE
  gl_FragColor.rgb = TONE(gl_FragColor.rgb);
  #endif
  #ifdef SRGB_TRANSFER
  gl_FragColor = sRGBTransferOETF(gl_FragColor);
  #endif
  // the dither: a static triangular noise of one level (the difference of two hashes), so a smooth dark gradient breaks its 8-bit bands
  vec2 q = gl_FragCoord.xy;
  gl_FragColor.rgb += (vec3(ign(q), ign(q + vec2(3.0, 7.0)), ign(q + vec2(11.0, 5.0))) - vec3(ign(q + vec2(19.0, 2.0)), ign(q + vec2(23.0, 13.0)), ign(q + vec2(29.0, 17.0)))) / 255.0;
}`;
export const FINISH_VERT = /* glsl */ `
precision highp float;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
attribute vec3 position;
attribute vec2 uv;
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

/** The GLSL tone mapping function of each of three's tone mappings (as OutputPass picks them). */
export const TONE: Record<number, string> = {
  [LinearToneMapping]: 'LinearToneMapping',
  [ReinhardToneMapping]: 'ReinhardToneMapping',
  [CineonToneMapping]: 'CineonToneMapping',
  [ACESFilmicToneMapping]: 'ACESFilmicToneMapping',
  [AgXToneMapping]: 'AgXToneMapping',
  [NeutralToneMapping]: 'NeutralToneMapping',
  [CustomToneMapping]: 'CustomToneMapping',
};
