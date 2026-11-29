// The shaders of the power lens's meshes (`flows.ts`, `rings.ts`, `plates.ts`), and the numbers they share with them.
import * as powerscale from '@/core/render/three/powerscale';

/** The brightness of the lines over the picture. */
export const STRENGTH = 1.25;
/** How much of a plate's brightness shows through what stands in front of it. */
export const HIDDEN_PLATE = 0.22;
/** Speed (units a second) and gap between pulses (units) at the foot and the top of the scale. */
const SPEED_LO = 1500,
  SPEED_HI = 5200,
  GAP_LO = 1500,
  GAP_HI = 800;
/** A held cable's lines (the hand draws its own). */
export const HELD = 3;

/** A line's tone in its strips' state: a use's amber, a hub's cyan, a source's white. */
export const TONE: Record<powerscale.Role, number> = { use: 0, hub: 1, source: 2 };

export const VERT = /* glsl */ `
attribute vec2 corner;
attribute vec4 iA, iB, iLook;
attribute vec3 iState;
uniform float uPixel;
varying float vS, vAcross, vLevel, vState, vSeed, vFade, vTone;
void main() {
  vec3 pa = (modelViewMatrix * vec4(iA.xyz, 1.0)).xyz, pb = (modelViewMatrix * vec4(iB.xyz, 1.0)).xyz;
  vec3 way = pb - pa;
  float len = max(length(way), 1e-3);
  vec3 dir = way / len;
  vec3 p = mix(pa, pb, corner.x);
  // the strip lies across the view ray
  vec3 side = cross(dir, p);
  side = dot(side, side) > 1e-8 ? normalize(side) : vec3(0.0, 1.0, 0.0);
  // never finer than two pixels each side: a thread from far, the cable's own size from close
  float px = uPixel * max(-p.z, 1.0);
  float w = max(iLook.x, px * 2.0);
  // each strip reaches a little past its ends, so two strips meet without a gap at a bend
  float end = corner.x * 2.0 - 1.0;
  p += dir * w * 0.6 * end + side * w * corner.y;
  // toward the eye: the cable's own sleeve is round the line
  p -= normalize(p) * iLook.z;
  gl_Position = projectionMatrix * vec4(p, 1.0);
  if (iState.y > ${(HELD - 0.5).toFixed(1)}) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  vS = mix(iA.w, iB.w, corner.x) + end * w * 0.6 * (iB.w - iA.w) / len;
  vAcross = corner.y;
  vLevel = iState.x;
  vState = iState.y;
  vTone = iState.z;
  vSeed = iLook.y;
  vFade = iLook.w;
}`;

/** The colour of a role at a place on its scale (GLSL): `tone` 0 a use, 1 a hub, 2 a source. */
const ROLE_GLSL = /* glsl */ `
vec3 role(float tone, float h) { return tone > 1.5 ? source(h) : (tone > 0.5 ? hub(h) : power(h)); }`;

export const FRAG = /* glsl */ `
uniform float uT, uClock, uStrength, uDim;
varying float vS, vAcross, vLevel, vState, vSeed, vFade, vTone;
${powerscale.powerGlsl()}
${ROLE_GLSL}
void main() {
  // a round line: a hot core, a soft edge
  float prof = pow(1.0 - min(abs(vAcross), 1.0), 1.7);
  vec3 col;
  float a;
  if (vState > 1.5) {
    // a cable that is out: red, pulsing, still
    float p = 0.5 + 0.5 * sin(uClock * 6.0 + vSeed * 6.2831853);
    col = warn() * (0.8 + 0.7 * p);
    a = prof * (0.4 + 0.45 * p);
  } else if (vState < 0.5) {
    // nothing runs: a dim thread
    col = role(vTone, 0.0) * 0.9;
    a = prof * 0.3;
  } else {
    // a pulse is a comet: a bright head, a tail behind it, going along the line toward the part
    float lv = max(vLevel, 0.1);
    float speed = mix(${SPEED_LO.toFixed(1)}, ${SPEED_HI.toFixed(1)}, lv), gap = mix(${GAP_LO.toFixed(1)}, ${GAP_HI.toFixed(1)}, lv);
    float f = fract((vS - uT * speed) / gap + vSeed);
    float head = pow(f, 9.0) * (1.0 - smoothstep(0.94, 1.0, f));
    float body = 0.14 + 0.2 * lv;
    // (the head is hotter than the line: paler, toward white at the top of the scale)
    col = role(vTone, lv) * body + role(vTone, min(1.0, lv + 0.35)) * (1.9 * head);
    a = prof * (0.5 + 0.5 * head);
  }
  // a stub of a hidden run fades in toward the cable it ends in
  a *= vFade > 0.0 ? smoothstep(0.0, vFade, vS) : 1.0;
  gl_FragColor = vec4(col * uStrength * uDim, a);
}`;

export const RING_VERT = /* glsl */ `
attribute vec2 corner;
attribute vec4 iRing;
attribute float iOpen;
uniform float uPixel;
varying vec2 vUv;
varying float vSeed;
void main() {
  vec3 c = (modelViewMatrix * vec4(iRing.xyz, 1.0)).xyz;
  // a ring is never smaller than a dozen pixels each side: from far it is still a mark
  float r = max(iRing.w, uPixel * max(-c.z, 1.0) * 13.0);
  gl_Position = projectionMatrix * vec4(c + vec3(corner * r * 1.6, 0.0), 1.0);
  if (iOpen < 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  vUv = corner * 1.6;
  vSeed = fract(dot(iRing.xyz, vec3(0.013, 0.007, 0.011)));
}`;

export const RING_FRAG = /* glsl */ `
uniform float uClock;
varying vec2 vUv;
varying float vSeed;
${powerscale.powerGlsl()}
float band(float d, float at, float hw) { return 1.0 - smoothstep(hw * 0.4, hw, abs(d - at)); }
void main() {
  float d = length(vUv), p = 0.5 + 0.5 * sin(uClock * 6.0 + vSeed * 6.2831853);
  // a steady ring, and a ripple that leaves it
  float r = fract(uClock * 0.8 + vSeed), ripple = band(d, 1.0 + 0.5 * r, 0.1) * (1.0 - r);
  float ring = band(d, 1.0, 0.09) * (0.55 + 0.45 * p);
  float a = clamp(ring + 0.7 * ripple, 0.0, 1.0);
  gl_FragColor = vec4(warn() * (1.0 + 0.5 * p), a);
}`;

export const NODE_VERT = /* glsl */ `
attribute vec2 corner;
attribute vec3 iAt, iEx, iEy;
attribute vec4 iLook;
varying vec2 vLocal, vHalf;
varying float vRole, vLevel, vState, vRound, vSeed;
void main() {
  // the plate and a margin round it, for the glow of its edge
  vHalf = vec2(length(iEx), length(iEy));
  vLocal = corner * vHalf * 1.14;
  vec4 mv = modelViewMatrix * vec4(iAt + iEx * corner.x * 1.14 + iEy * corner.y * 1.14, 1.0);
  // toward the eye a little: the plate lies just over what it marks
  mv.xyz -= normalize(mv.xyz) * 16.0;
  gl_Position = projectionMatrix * mv;
  vRole = iLook.x; vLevel = iLook.y; vState = iLook.z; vRound = iLook.w;
  vSeed = fract(dot(iAt, vec3(0.011, 0.007, 0.013)));
}`;

export const NODE_FRAG = /* glsl */ `
uniform float uClock, uStrength;
varying vec2 vLocal, vHalf;
varying float vRole, vLevel, vState, vRound, vSeed;
${powerscale.powerGlsl()}
${ROLE_GLSL}
// the signed distance to a rounded box: negative inside
float sdBox(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
void main() {
  float d = sdBox(vLocal, vHalf, vRound), w = max(26.0, 0.1 * min(vHalf.x, vHalf.y));
  // a bright edge and a soft fill: the node's outline, so it reads as a thing and not a smear
  float edge = 1.0 - smoothstep(0.0, w, abs(d));
  float fill = 1.0 - smoothstep(-w, w * 0.4, d);
  vec3 col;
  float a;
  if (vState > 1.5) {
    // fed by a cable that is out: red, pulsing
    float p = 0.5 + 0.5 * sin(uClock * 6.0 + vSeed * 6.2831853);
    col = warn() * (0.8 + 0.6 * p);
    a = edge * (0.5 + 0.4 * p) + fill * 0.2 * p;
  } else if (vState < 0.5) {
    // nothing passes: a dim outline
    col = role(vRole, 0.0);
    a = edge * 0.45 + fill * 0.06;
  } else {
    float lv = max(vLevel, 0.2), breathe = 0.86 + 0.14 * sin(uClock * 2.4 + vSeed * 6.2831853);
    col = role(vRole, lv) * (0.9 + 0.5 * lv);
    a = (edge * 0.95 + fill * (0.2 + 0.2 * lv)) * breathe;
  }
  if (d > w * 1.2) discard;
  gl_FragColor = vec4(col * uStrength, a);
}`;
