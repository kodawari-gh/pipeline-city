// The Low city's facade shader (`lowfacade.ts`): the vertex shader's parts (GLSL).
import { CELLS } from './lowconsts';

/** The vertex shader's attributes and varyings, after the common chunk. */
export const LOW_VERT_HEAD = `#include <common>
attribute vec2 fuv;
attribute vec4 look;
attribute vec3 aux;
attribute vec3 tint;
attribute vec3 wash;
attribute vec2 washY;
uniform float fPixel, fNight;
varying vec2 vLowBay, vLowFuv;
varying float vLowWide, vLowY;
flat varying vec2 vLowOff, vLowWashY;
flat varying vec4 vLowLook;
flat varying vec3 vLowTint, vLowWash;
flat varying float vLowFac, vLowKind, vLowNight, vLowSeed, vLowMetal;`;

/** The vertex shader's work after `begin_vertex`: thin things held a pixel wide, the wall's bays and its building's values. */
export const LOW_VERT_BODY = `#include <begin_vertex>
int lowKind = int(aux.y + 0.5);
// a thin thing far off holds a whole pixel's width, as facadeMaterial's does (plain, beacon, LED band)
float lowWide = 1.0;
if (look.w > 0.5 && (lowKind == 2 || lowKind == 3 || lowKind == 5)) {
  vec3 wo = transformed - look.xyz, wa = abs(wo), wm = look.w < 1.5 ? vec3(1.0, 0.0, 1.0) : look.w < 2.5 ? vec3(0.0, 1.0, 0.0) : vec3(1.0);
  // (a lit beacon to two pixels: Low's picture is upscaled to the screen, and one pixel of red comes out a dull dot, not High's bright one;
  // by day, unlit, one pixel, or a dark dot tops each mast)
  vec3 wg = mix(wa, max(wa, vec3(distance(transformed, cameraPosition) * fPixel * (lowKind == 3 ? 1.0 + fNight : 1.0))), wm);
  transformed += sign(wo) * (wg - wa);
  lowWide = dot(wa / wg, wm) / dot(wm, wm);
}
// the wall in bays and storeys, and the atlas cell its seed picks; a seed also mirrors the wall across, so the cells do not repeat as one grid
vLowBay = fuv / max(look.xy, vec2(0.1));
if (fract(aux.x * 0.7548776662) > 0.5) vLowBay.x = -vLowBay.x;
if (fract(aux.x * 0.4142135624) > 0.5) vLowBay.y = -vLowBay.y;
// the building's own cell phase: whole cells, so the frame's edges still meet
vLowOff = floor(vec2(fract(aux.x * 0.6180339), fract(aux.x * 0.3247)) * ${CELLS}.0);
vLowFuv = fuv; vLowLook = look; vLowTint = tint; vLowWash = wash; vLowWashY = washY; vLowWide = lowWide; vLowY = (modelMatrix * vec4(transformed, 1.0)).y;
vLowFac = lowKind == 0 || lowKind == 6 ? 1.0 : 0.0;
vLowKind = float(lowKind);
vLowSeed = aux.x;
vLowMetal = aux.z;
// each building's own night level, so the lit rooms do not all come up together
vLowNight = 0.9 + 0.2 * fract(aux.x * 0.5698402909);`;
