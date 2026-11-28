// The Low city's facade shader (`lowfacade.ts`): its walls' rooms window by window, their covers and their light at night (GLSL).
import { RIB_LIT, RIB_LITE } from './lowconsts';

/** The fragment shader's helpers after `LOW_FRAG_HEAD`: noise, a ribbon's cover and the rooms' light. */
export const LOW_FRAG_RIB = `float lowNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(lowH(i), lowH(i + vec2(1.0, 0.0)), f.x), mix(lowH(i + vec2(0.0, 1.0)), lowH(i + vec2(1.0, 1.0)), f.x), f.y);
}
// how much the rooms in use gather at a place on a wall: in patches up it and along it (High's fGather)
float lowGather(vec2 p, float seed) { return (0.35 + 1.3 * lowNoise(vec2(seed * 3.3, p.y / 34.0))) * (0.55 + 0.9 * lowNoise(p / vec2(23.0, 16.0) + seed * 5.1)); }
// a band's ribbon window by window, as High's: its place in the window (o: 0..1 across, up the glass), its lites' slim dark mullions about
// ${RIB_LITE} m apart, a home's curtains drawn to the sides (a few closed) or an office's blind part way down, by High's hashes. Each goes to
// its mean where a pixel covers it, so a far ribbon does not shimmer. The window sits back in the wall: its reveal's shadow along the head
// and down one side. x: the mullions' share of the glass, y: the cover's, z: the fold, w: the reveal's shade
vec4 lowRibCover(vec2 g, vec2 fw) {
  vec2 id = floor(g);
  float shop = 1.0 - step(0.5, id.y);
  vec4 w = lowRibWin(shop);
  vec2 win = w.zw, o = clamp((fract(g) - w.xy) / win, 0.0, 1.0), ow = fw / win;
  float home = step(5.5, vLowKind) * step(vLowKind, 6.5), cf = smoothstep(0.1, 0.35, max(fw.x, fw.y)), fine = smoothstep(0.05, 0.18, max(fw.x, fw.y));
  float wm = win.x * vLowLook.x, lite = wm / max(1.0, floor(wm / ${RIB_LITE} + 0.5)), mpx = fw.x * vLowLook.x;
  float mull = 1.0 - smoothstep(0.035 - mpx, 0.035 + mpx, (0.5 - abs(fract(o.x * wm / lite) - 0.5)) * lite);
  mull = mix(mull, 0.07 / lite, smoothstep(0.1, 0.35, mpx / lite));
  float h2 = lowH(id * 1.37 + vLowSeed + 7.1);
  float drop = step(0.55, h2) * fract(h2 * 13.7), cw = 0.06 + 0.22 * fract(h2 * 7.3), sheer = step(0.84, h2);
  float cov = home > 0.5
    ? max(sheer, max(1.0 - smoothstep(cw - ow.x, cw + ow.x, o.x), smoothstep(1.0 - cw - ow.x, 1.0 - cw + ow.x, o.x)))
    : step(0.01, drop) * smoothstep(1.0 - drop - ow.y, 1.0 - drop + ow.y, o.y);
  // (a curtain's pleats, about 0.29 m apart, go to their mean before they are two pixels wide)
  float pleat = mix(0.82 + 0.18 * sin(o.x * wm * 22.0), 0.82, smoothstep(0.04, 0.08, mpx));
  float fold = mix(home > 0.5 ? pleat : 0.86 + 0.14 * o.y, 1.0, fine);
  vec2 f = fract(g);
  float hi = w.y + w.w - 0.14 * w.w, si = w.x + 0.07 * w.z;
  float rev = max(smoothstep(hi - fw.y, hi + fw.y, f.y), 1.0 - smoothstep(si - fw.x, si + fw.x, f.x));
  return vec4(mull, mix(cov, mix(0.22, 0.44, home), cf) * (1.0 - shop), fold, mix(rev, 0.1, cf) * 0.6);
}
// a lit room's lamp and level, for the frame round its window (lowRibLight sets it)
vec3 lowRibLamp = vec3(0.0);
// a wall's windows at night (a band's ribbon or a punched wall's), room by room as High's, by its hashes: each building has its share of lit rooms and its habit (a home lit room
// by room, one or two bays; an office in whole floors, in zones of a few bays, desk by desk, or in stacks a few storeys high), gathered in
// patches; a zone now and then turns its lights on or off on its own slow clock. Its lamps' own warmth, each room a little off it and at its
// own level, a few a fluorescent green or a screen's blue, tinted by the glass. A dark room still shows a little (a corridor's light, a
// standby lamp); a curtain or a blind lets less through; a home's lamp shade hangs in the room, in depth. The ground floor is shops, each a
// few bays wide, open or shut as one, in its own light. A building's rooms come on at its own time as the night comes. The glass mirrors the
// walls across the street (their lit windows) under a roof line that wanders, the night sky over it. Far off, each goes to its mean.
// c: lowRibCover's; V: the eye's ray to the wall, N: the wall's normal (both world)
vec3 lowRibLight(vec2 g, vec2 fw, vec4 c, vec3 V, vec3 N) {
  vec2 id = floor(g), f = fract(g);
  float seed = vLowSeed, refl = vLowMetal, home = step(5.5, vLowKind) * step(vLowKind, 6.5), shop = 1.0 - step(0.5, id.y);
  float cx = smoothstep(0.1, 0.35, fw.x), cf = max(cx, smoothstep(0.1, 0.35, fw.y)), fine = smoothstep(0.05, 0.18, max(fw.x, fw.y));
  float h = lowH(id + seed), h3 = lowH(id * 2.71 + seed * 0.13 + 3.3);
  float habit = lowH(vec2(floor(seed) * 0.37, 21.7)), share = 0.06 + 0.42 * lowH(vec2(seed * 0.731, 5.3)), hw = lowH(vec2(seed, 8.1));
  float zw = home > 0.5 ? 1.0 + step(0.55, lowH(vec2(seed, 8.7))) : habit < 0.2 ? 7.0 + floor(8.0 * hw) : habit < 0.55 ? 2.0 + floor(4.0 * hw) : habit < 0.8 ? 1.0 : 2.0 + floor(2.0 * hw);
  float zh = home < 0.5 && habit >= 0.8 ? 3.0 + floor(6.0 * lowH(vec2(seed, 19.3))) : 1.0;
  float zone = floor(id.x / zw), fl = floor(id.y / zh), cz = smoothstep(0.08, 0.25, fw.x / zw), cv = smoothstep(0.1, 0.35, fw.y / zh), cr = max(cz, cv);
  float gather = lowGather(vLowFuv, seed), gatherZ = lowGather(vec2(zone * zw * vLowLook.x, fl * zh * vLowLook.y), seed);
  float rf = lowH(vec2(fl * 0.37 + seed, 2.9)), zt = fract(vLowFuv.x / (vLowLook.x * zw)), zs = 0.5 * smoothstep(0.04, 0.16, fw.x / zw);
  float occ = home > 0.5 ? share * gatherZ : min(1.0, share * 2.6 * rf * rf * gatherZ);
  float swN = floor(fTime / (70.0 + 170.0 * lowH(vec2(zone + seed, fl + 1.7))) + lowH(vec2(fl + seed, zone + 2.3)));
  float zlit = abs(step(lowH(vec2(zone * 1.91 + seed, fl * 0.83 + 4.7)), occ) - step(0.94, lowH(vec2(zone * 3.1 + seed + swN * 0.77, fl * 1.3 + 6.1))));
  if (zs > 0.0) zlit = mix(zlit, 0.5 * (zlit + step(lowH(vec2((zt < 0.5 ? zone - 1.0 : zone + 1.0) * 1.91 + seed, fl * 0.83 + 4.7)), occ)), 1.0 - smoothstep(0.0, zs, min(zt, 1.0 - zt)));
  float lit = mix(mix(zlit, occ, cz), share * gather * mix(0.86, 1.0, home), cv);
  lit *= mix(mix(step(h3, 0.9), 0.9, cx), 1.0, home);
  lit = max(lit, 0.05);
  float sw = 1.0 + floor(3.0 * lowH(vec2(seed, 13.7))), sid = floor(id.x / sw), hs = lowH(vec2(sid + seed * 2.3, 11.3)), sOpen = step(lowH(vec2(sid + seed, 17.1)), 0.8);
  vec3 sCol = hs < 0.5 ? vec3(1.0, 0.8, 0.58) : hs < 0.64 ? vec3(0.3, 0.8, 1.0) : hs < 0.78 ? vec3(1.0, 0.58, 0.2) : hs < 0.92 ? vec3(1.0, 0.32, 0.2) : vec3(1.0, 0.26, 0.64);
  sCol = mix(sCol, vec3(1.0, 0.7, 0.5), cx);
  lit = mix(lit, mix(sOpen, 0.8, cx), shop);
  float hc = lowH(vec2(zone + seed * 3.1, fl + 9.2)), bt = lowH(vec2(floor(seed) * 0.61, 33.1));
  float kz = mix(0.55 + 0.7 * lowH(vec2(hc, 3.7)), 1.0, cr) * (0.72 + 0.56 * lowH(vec2(floor(seed) * 0.43, 41.9)));
  vec3 lamp = lowLampCol(mix(0.68 * bt, 0.55 + 0.45 * bt, home) + (hc - 0.5) * 0.55 * (1.0 - cr));
  lamp = mix(lamp, mix(vec3(0.7, 1.0, 0.82), vec3(0.42, 0.56, 1.0), home), step(0.95, hc) * (1.0 - cr));
  lamp = mix(lamp, sCol, shop) * mix(vec3(1.0), vLowTint / max(max(vLowTint.r, vLowTint.g), max(vLowTint.b, 1e-3)), refl * 0.5 * (1.0 - shop));
  // a home's lamp shade, in depth: the eye's ray goes on into the room (its bays wide, a storey high, a few metres deep) and meets the shade
  float inLit = mix(0.36, 0.4, home);
  if (home > 0.5 && fine < 0.999) {
    vec3 rd = vec3(dot(V, vec3(N.z, 0.0, -N.x)), V.y, max(-dot(V, N), 0.02));
    vec4 w = lowRibWin(shop);
    float rw = zw * vLowLook.x, rc = (w.y + w.w) * vLowLook.y + 0.12, hr = lowH(vec2(zone + seed, id.y + 0.5)), dep = 3.4 + 1.8 * lowH(vec2(seed, 1.9));
    vec3 oc = vec3(clamp(vLowFuv.x - zone * rw, 0.0, rw), clamp(f.y * vLowLook.y, 0.01, rc - 0.01), 0.0) - vec3(rw * (0.3 + 0.4 * hr), rc - 0.55, dep * 0.55);
    float b = dot(oc, rd), q = dot(oc, oc) - 0.05;
    inLit = mix(inLit, b < 0.0 && b * b > q ? 3.0 : inLit, 1.0 - fine);
  }
  float through = mix(inLit, mix(0.3, 0.4, home) * c.z, c.y);
  float bNight = mix(smoothstep(0.0, 0.2, fNight - 0.8 * lowH(vec2(floor(seed) * 0.29, 51.3))), fNight, shop);
  lowRibLamp = lamp * lit * 0.06 * bNight;
  vec3 rooms = lamp * (${RIB_LIT} * kz * lit * through * (1.0 - 0.5 * refl * (1.0 - shop)) * (bNight * mix(0.6, 1.2, shop) + 0.02));
  // the mirror: the eye's ray turned by the glass meets the walls across (their lit windows, a pane each, some lit), the road under them, the
  // sky over their roof line
  vec3 R = reflect(V, N);
  vec2 rs = vec2(dot(R, vec3(N.z, 0.0, -N.x)), R.y) / max(dot(R, N), 0.1) + (vec2(h, lowH(id * 1.37 + seed + 7.1)) - 0.5) * (0.01 + 0.025 * refl) * (1.0 - cf);
  vec2 rp = vec2(vLowFuv.x, vLowY) + rs * (abs(N.x) > 0.5 ? 32.0 : 24.0), rg = rp / vec2(3.0, 3.4), rq = fract(rg);
  float hit = 1.0 - smoothstep(-0.7, 0.7, rp.y - 13.0 - 32.0 * lowNoise(vec2(rp.x / 34.0, seed * 0.37)));
  float road = 1.0 - smoothstep(-0.4, 0.4, rp.y), pane = mix(lowBand(0.18, 0.82, rq.x, 0.1) * lowBand(0.22, 0.78, rq.y, 0.1), 0.34, cf);
  vec3 across = fHor * 0.3 * (1.0 - 0.3 * pane) + vec3(1.0, 0.76, 0.5) * pane * mix(step(0.74, lowH(floor(rg) + seed)), 0.26, cf) * 0.55 * fNight;
  vec3 mirrorK = mix(mix(vec3(0.1 + 0.09 * h), vLowTint * 1.7, refl * 0.9), vec3(1.0), pow(1.0 - clamp(-dot(V, N), 0.0, 1.0), 5.0));
  return rooms + mirrorK * (hit * mix(across, fHor * 0.09, road) + (1.0 - hit) * fHor * 0.3);
}`;
