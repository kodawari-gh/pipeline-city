// The Low city's facade shader (`lowfacade.ts`): the fragment shader's declarations and the helpers of its windows and ribbons (GLSL).
import { CELLS, LOW_FW, LOW_LAMPS, WIN } from './lowconsts';

/** The fragment shader's head: the common chunk, the uniforms and varyings, the atlas's and the windows' helpers. */
export const LOW_FRAG_HEAD = `#include <common>
uniform float fNight, fTime, fLampK;
uniform vec3 fHor, fSun, fSunCol, fLampCol, fLampPos[${LOW_LAMPS}];
varying vec2 vLowBay, vLowFuv;
varying float vLowWide, vLowY;
flat varying vec2 vLowOff, vLowWashY;
flat varying vec4 vLowLook;
flat varying vec3 vLowTint, vLowWash;
flat varying float vLowFac, vLowKind, vLowNight, vLowSeed, vLowMetal;
// the day wall's parts, set by the map step and read after the vertex colour: the atlas shade (the frame's tone, the glass mixed in by its mask) and the glass mask
vec3 lowShade = vec3(1.0);
float lowGlassM = 0.0;
// a band's ribbon (or any wall at night) room by room (lowRibCover), set by the map step for the colour and the night steps: its mullions,
// its cover, the fabric's fold
vec4 lowRibC = vec4(0.0, 0.0, 1.0, 0.0);
// a far pane's share of the pixel by day, set by the colour step: the emissive step puts the sky it mirrors there
float lowMirM = 0.0;
// a sign's light at night, set by the colour step (its glyphs: neon tubes on its dark board, or dark on its lit box)
vec3 lowSign = vec3(0.0);
float lowH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
// a sign's glyph, as High's fGlyph: a few strokes on a grid by its hash; the distance to the nearest (in its cell, 0..1)
float lowGlyph(vec2 c, float gh) {
  float d = 9.0;
  for (int k = 0; k < 3; k++) {
    float fk = float(k), a = lowH(vec2(gh, fk + 0.5)), b = lowH(vec2(gh, fk + 3.5));
    if (lowH(vec2(gh, fk + 6.5)) > 0.35) d = min(d, length(max(abs(c - vec2(a < 0.5 ? 0.5 : a < 0.75 ? 0.28 : 0.72, 0.5 * fk)) - vec2(a < 0.5 ? 0.5 : 0.28, 0.0), 0.0)));
    if (lowH(vec2(gh, fk + 9.5)) > 0.45) d = min(d, length(max(abs(c - vec2(0.5 * fk, b < 0.5 ? 0.5 : b < 0.75 ? 0.28 : 0.72)) - vec2(0.0, b < 0.5 ? 0.5 : 0.28), 0.0)));
  }
  return d;
}
// a room's lamp by its warmth, from 0 (a cold daylight tube) through a neutral white to 1 (an old warm bulb), as High's fLampCol
vec3 lowLampCol(float t) {
  vec3 c = mix(vec3(0.74, 0.87, 1.0), vec3(1.0, 0.87, 0.68), smoothstep(0.0, 0.5, t));
  return mix(c, vec3(1.0, 0.62, 0.32), smoothstep(0.5, 1.0, t));
}
// the facade's own window (look.zw, as base's towers/building.ts sets it: centred across, win.y tall from a sill up) mapped onto the atlas's window,
// so a band keeps its ribbon and a glass front its pane. lowLocal is the pixel's place in the atlas cell, unclamped
vec2 lowWin() { return max(vLowLook.zw, vec2(0.05)); }
vec2 lowLocal() {
  vec2 win = lowWin(), lo = vec2(0.5 - 0.5 * win.x, (1.0 - win.y) * 0.6);
  return vec2(${WIN.u0}, ${WIN.v0}) + (fract(vLowBay) - lo) / win * vec2(${WIN.u1 - WIN.u0}, ${WIN.v1 - WIN.v0});
}
// the atlas's window per facade window: how far the cell's derivatives stretch (the mip follows the remapped pixel)
vec2 lowScale() { return vec2(${WIN.u1 - WIN.u0}, ${WIN.v1 - WIN.v0}) / lowWin(); }
// the atlas cell of this bay: the building's phase, and a cell picked per bay by a hash, so no two bays repeat one grid
vec2 lowAtlas() {
  vec2 bay = floor(vLowBay) + vLowOff;
  float h = fract(sin(dot(bay, vec2(12.9898, 78.233)) + vLowSeed * 3.1) * 43758.5453);
  vec2 pick = floor(vec2(h, fract(h * 7.31)) * ${CELLS}.0);
  return (mod(bay + pick, ${CELLS}.0) + clamp(lowLocal(), 0.0, 1.0)) / ${CELLS}.0;
}
// a far wall's panes by day, with no texel read: one window a bay and a storey, its edge as wide as the pixel (fwidth). Where a bay or a
// storey is under a few pixels, its window is its share of the cell, as High's: no pixel picks a pane or a frame
float lowWinMask() {
  vec2 fw = fwidth(vLowBay) + 1e-4, f = fract(vLowBay);
  vec2 win = lowWin(), lo = vec2(0.5 - 0.5 * win.x, (1.0 - win.y) * 0.6), hi = lo + win;
  vec2 e = min(fw, 0.5 * win);
  vec2 m = mix(smoothstep(lo - e, lo + e, f) * (1.0 - smoothstep(hi - e, hi + e, f)), win, smoothstep(vec2(0.1), vec2(0.35), fw));
  return m.x * m.y;
}
// a wall in High's bays and storeys (the facade's own uv, not mirrored, so each window is High's), and a pixel's share of each, scaled by
// LOW_FW (see there)
vec2 lowRibUv() { return vLowFuv / max(vLowLook.xy, vec2(0.1)); }
vec2 lowRibFw() { return fwidth(lowRibUv()) * ${LOW_FW} + 1e-4; }
// a wall's window in its cell, as High's: xy its sill's corner, zw its size. The ground floor's shop window is wider and down to the pavement
vec4 lowRibWin(float shop) {
  vec2 win = mix(lowWin(), vec2(0.94, 0.66), shop);
  return vec4(0.5 - 0.5 * win.x, mix((1.0 - win.y) * 0.6, 0.05, shop), win);
}
float lowBand(float a, float b, float x, float w) { return smoothstep(a - w, a + w, x) - smoothstep(b - w, b + w, x); }
// a band's ribbon: the glass of each storey's window, the frame between. The mask is the glass (0..1), antialiased by the pixel's width;
// where a bay or a storey is under a pixel, its mean (the window's part of the cell)
float lowRibGlass() {
  vec2 g = lowRibUv(), fw = lowRibFw(), f = fract(g);
  vec4 w = lowRibWin(1.0 - step(0.5, floor(g.y)));
  vec2 e = mix(smoothstep(w.xy - fw, w.xy + fw, f) - smoothstep(w.xy + w.zw - fw, w.xy + w.zw + fw, f), w.zw, smoothstep(0.1, 0.35, fw));
  return e.x * e.y;
}`;
