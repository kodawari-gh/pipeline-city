// The window's quad (`view.ts`): it shows the city's picture, each screen pixel its block's average, with the glow round the lights and the
// room's own picture in the glass. To any other camera than the one the picture is drawn for it shows the sky's cube.
import { Color, Matrix4, Mesh, PlaneGeometry, ShaderMaterial, Vector2, Vector3 } from 'three';
import type * as threeTypes from 'three';

const QUAD_VERT = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

/** The picture is drawn at this many pixels per screen pixel each way (with multisampling on), and the quad averages each block of them. */
export const SUPER = 2;

// the picture's pixel for a screen pixel: at the corner its block's texels share, so the linear filter averages the block in one tap
const QUAD_FRAG = /* glsl */ `
uniform sampler2D tOut, tGlow, tMirror;
uniform samplerCube tEnv;
uniform vec2 off, inv, mirrorPx;
uniform float live, ss, glowK, mirrorK;
uniform vec3 tint, glassN;
uniform mat4 mirrorOf;
varying vec3 vWorld;
const float CAP = 4.0;
/** The room's picture in the glass at this point, blurred a little, as the glass reflects it (little head on, much at a slant). */
vec3 inGlass() {
  vec4 q = mirrorOf * vec4(vWorld, 1.0);
  vec2 u = q.xy / q.w;
  vec3 r = texture2D(tMirror, u).rgb * 0.28;
  r += (texture2D(tMirror, u + mirrorPx * vec2(1.6, 0.4)).rgb + texture2D(tMirror, u + mirrorPx * vec2(-1.6, -0.4)).rgb) * 0.12;
  r += (texture2D(tMirror, u + mirrorPx * vec2(0.5, 1.5)).rgb + texture2D(tMirror, u + mirrorPx * vec2(-0.5, -1.5)).rgb) * 0.12;
  r += (texture2D(tMirror, u + mirrorPx * vec2(1.1, -1.2)).rgb + texture2D(tMirror, u + mirrorPx * vec2(-1.1, 1.2)).rgb) * 0.12;
  r = min(max(r, vec3(0.0)), vec3(CAP));
  // the room's dim things (its walls, the plant) would only veil the city: what shows is its lamps and screens, and the brightest stays a ghost
  float l = max(max(r.r, r.g), r.b);
  r = mix(r, vec3(l), 0.35) * smoothstep(0.02, 0.14, l);
  float s = 1.0 - abs(dot(normalize(vWorld - cameraPosition), glassN));
  r *= min(0.2, 0.09 + 0.91 * s * s * s * s * s) * mirrorK;
  return r / (1.0 + max(max(r.r, r.g), r.b) / 0.1);
}
void main() {
  vec2 uv = (gl_FragCoord.xy - off) * ss * inv;
  vec3 c = live > 0.5 ? texture2D(tOut, uv).rgb : textureCube(tEnv, normalize(vWorld - cameraPosition)).rgb;
  // a bad pixel out there must not reach the room's bloom, which would spread it over the whole frame
  c = min(max(c, vec3(0.0)), vec3(1e3));
  if (live > 0.5 && glowK > 0.0) c += texture2D(tGlow, uv).rgb * glowK;
  // the sun's glints off cars and panes held to a glow: the room's bloom would spread a pixel of them over the street
  c *= min(1.0, CAP / max(max(c.r, c.g), max(c.b, 1e-4)));
  c *= tint;
  if (live > 0.5 && mirrorK > 0.0) c += inGlass();
  gl_FragColor = vec4(c, 1.0);
}`;

/** The window's opening, in room units: its middle, its size, the depth of the glass. */
export type WindowRect = readonly [cx: number, cy: number, w: number, h: number, z: number];

const noTexture = (): threeTypes.IUniform<threeTypes.Texture | null> => ({ value: null });

const quadUniforms = (env: threeTypes.Texture, glass: number) => ({
  tOut: noTexture(),
  tEnv: { value: env },
  off: { value: new Vector2() },
  inv: { value: new Vector2(1, 1) },
  live: { value: 0 },
  ss: { value: 1 },
  tGlow: noTexture(),
  glowK: { value: 0 },
  tint: { value: new Color(glass, glass, glass) },
  tMirror: noTexture(),
  mirrorOf: { value: new Matrix4() },
  mirrorK: { value: 0 },
  mirrorPx: { value: new Vector2() },
  glassN: { value: new Vector3(0, 0, 1) },
});

export type QuadMaterial = ShaderMaterial & { uniforms: ReturnType<typeof quadUniforms> };

export type QuadMesh = Mesh<PlaneGeometry, QuadMaterial>;

/** The quad in the window's opening and its material. `env`: the sky's cube; `glass`: the glass's share of the light. */
export function windowQuad(
  [cx, cy, w, h, z]: WindowRect,
  env: threeTypes.Texture,
  glass: number,
): { quad: QuadMaterial; mesh: QuadMesh } {
  const uniforms = quadUniforms(env, glass);
  const quad = Object.assign(new ShaderMaterial({ vertexShader: QUAD_VERT, fragmentShader: QUAD_FRAG, uniforms }), {
    uniforms,
  });
  const mesh = new Mesh(new PlaneGeometry(w, h), quad);
  mesh.position.set(cx, cy, z);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  // (after what stands before it, so the query in `Sight` sees what hides it)
  mesh.renderOrder = 1;
  return { quad, mesh };
}
