// The Low city's facade shader (`lowfacade.ts`): the fragment shader's steps, in the Lambert's own order (GLSL).
import {
  CELLS,
  LAMP_REACH,
  LOW_DAY_GLASS,
  LOW_FAR,
  LOW_FAR_GLASS,
  LOW_FAR_MIRROR,
  LOW_LAMPS,
  LOW_NIGHT_WALL,
  LOW_RIB_GLASS,
  LOW_TOP_MIP,
  RIB_FABRIC,
  RIB_FRAME,
  RIB_WIN,
} from './lowconsts';

/** After the lights: the street lamps' analytic term. */
export const LOW_FRAG_LAMPS = `#include <lights_fragment_end>
// the lamps at night, analytic per pixel (the PointLights' falloff and Lambert term, on the wall's view-space normal); off by day (fLampK 0)
if (fLampK > 0.0) {
  vec3 lowP = -vViewPosition, lowL = vec3(0.0);
  for (int i = 0; i < ${LOW_LAMPS}; i++) {
    vec3 d = (viewMatrix * vec4(fLampPos[i], 1.0)).xyz - lowP;
    float dist = max(length(d), 0.001);
    lowL += fLampCol * (saturate(1.0 - dist / ${LAMP_REACH}.0) / max(dist * dist, 0.01)) * max(dot(normal, d / dist), 0.0);
  }
  reflectedLight.directDiffuse += lowL * (fLampK * RECIPROCAL_PI) * diffuseColor.rgb;
}`;

/** In the map's place: the atlas's cell or the ribbon, the glass's tint, the night's tint. */
export const LOW_FRAG_MAP = `{
  vec2 lowUv = lowAtlas(), lowDx = dFdx(vLowBay) * lowScale() / ${CELLS}.0, lowDy = dFdy(vLowBay) * lowScale() / ${CELLS}.0;
  // far off at night, the wall's albedo is the map's mean (its top mip), not its window texels: no dark dots on a far tower
  float lowFarM = smoothstep(${LOW_FAR.near}.0, ${LOW_FAR.far}.0, length(vViewPosition)) * fNight;
  // a band's wall is its ribbon by day (the frame's beige, the glass's dark pane), not the atlas's punched windows; lowRib is 1 on a band's wall
  float lowRib = 1.0 - step(0.001, abs(vLowLook.w - ${RIB_WIN[1]}));
  // (its frame each storey a touch different, as High's; its tone is High's lit beige under this lambert)
  float lowG = lowRibGlass();
  vec2 lowRg2 = lowRibUv(), lowRfw = lowRibFw();
  // (any wall's at night: its rooms are a ribbon's, room by room)
  if (vLowFac > 0.5 && (lowRib > 0.5 || fNight > 0.0)) lowRibC = lowRibCover(lowRg2, lowRfw);
  vec3 lowRibFr = vec3(${RIB_FRAME.join(', ')}) * (0.92 + 0.14 * mix(lowH(vec2(floor(lowRg2.y), vLowSeed)), 0.5, smoothstep(0.1, 0.35, lowRfw.y)));
  vec4 lowNear = mix(textureGrad(map, lowUv, lowDx, lowDy), vec4(mix(lowRibFr, vec3(0.09, 0.1, 0.12), lowG), lowG), lowRib);
  vec4 lowTex = mix(lowNear, textureLod(map, lowUv, ${LOW_TOP_MIP}.0), lowFarM);
  diffuseColor.rgb *= mix(vec3(1.0), lowTex.rgb, vLowFac);
  // a glass pane takes its building's own tint (scaled to its brightest channel, so the atlas's dark glass keeps its level), by the glass mask (alpha)
  vec3 lowTn = vLowTint / max(max(vLowTint.r, vLowTint.g), max(vLowTint.b, 1e-3));
  diffuseColor.rgb *= mix(vec3(1.0), lowTn, lowTex.a * vLowFac);
  // the day parts for the colour step: the frame's shade (the glass mask's mean at a distance counts as the frame's own tone), the glass mask
  lowShade = mix(lowTex.rgb, vec3(0.84), lowTex.a);
  lowGlassM = lowTex.a * vLowFac;
  // at night the walls go cool and dark between the windows, as base's do (the lamps light the darker albedo too); by day fNight is 0
  diffuseColor.rgb *= mix(vec3(1.0), vec3(${LOW_NIGHT_WALL.join(', ')}), fNight * vLowFac);
}`;

/** After the vertex colour: the other kinds' day colours (signs, panels) and a wall's day look. */
export const LOW_FRAG_COLOR = `#include <color_fragment>
if (vLowFac == 0.0) {
  if (vLowKind == 5.0) diffuseColor.rgb = mix(vec3(0.04), vec3(0.55, 0.58, 0.6), vLowMetal);
  else if (vLowKind == 9.0) diffuseColor.rgb = vec3(0.55, 0.58, 0.6);
  else if (vLowKind == 4.0) diffuseColor.rgb = vec3(0.32, 0.34, 0.36);
  // a sign, as High's: a dark case; on its face (look.w 0 or 1) its glyphs in a stack or a row, paint by day (tubes on a dark board, or
  // dark on a box in the sign's colour), lit at night (lowSign). Far off, their mean
  else if (vLowKind == 8.0) {
    vec3 lowCol = vColor.rgb;
    diffuseColor.rgb = vec3(0.022, 0.024, 0.027);
    if (vLowLook.w > -0.5) {
      vec2 sz = vLowLook.xy, p = vec2(vLowFuv.x, vLowFuv.y - vLowLook.z), pw = fwidth(p);
      float cell = min(sz.x, sz.y), box = vLowLook.w;
      vec2 cnt = floor(sz / cell + 0.001), q = (p - (sz - cnt * cell) * 0.5) / cell, gid = clamp(floor(q), vec2(0.0), cnt - 1.0), c = (q - gid - 0.15) / 0.7;
      float px = max(pw.x, pw.y) / (cell * 0.7), far = smoothstep(0.12, 0.45, px), d = lowGlyph(c, lowH(gid + vLowSeed * 1.31));
      float dead = step(0.94, lowH(gid * 3.7 + vLowSeed));
      float th = mix(0.05, 0.085, box), tube = mix(smoothstep(th + px, th - px, d), 0.3, far), halo = mix(exp(-d * d * 30.0), 0.55, far) * (1.0 - tube);
      float edge = min(min(p.x, sz.x - p.x), min(p.y, sz.y - p.y)), rim = smoothstep(0.05 - pw.x, 0.05 + pw.x, edge);
      vec3 neon = (lowCol * 1.75 + vec3(0.22)) * tube * (1.0 - dead) + lowCol * 0.3 * halo * (1.0 - dead);
      vec3 boxed = lowCol * 0.72 * (1.0 - tube) * (0.72 + 0.28 * smoothstep(0.0, cell * 0.5, edge));
      diffuseColor.rgb = mix(mix(diffuseColor.rgb, lowCol * 0.5, tube * (1.0 - dead)), mix(lowCol * 0.62 + 0.1, vec3(0.03), tube), box) * mix(0.3, 1.0, rim);
      lowSign = mix(neon, boxed, box) * rim;
    }
  }
  else if (vLowKind == 7.0) {
    // a solar panel, as facadeMaterial's day diffuse: dark blue cells on fine silver lines
    vec2 sg = vLowFuv * 2.0, sw = fwidth(sg), sd = abs(fract(sg) - 0.5);
    float sl = mix(max(smoothstep(0.44 - sw.x, 0.44 + sw.x, sd.x), smoothstep(0.44 - sw.y, 0.44 + sw.y, sd.y)), 0.2, smoothstep(0.2, 0.6, max(sw.x, sw.y)));
    diffuseColor.rgb = mix(vec3(0.012, 0.022, 0.06), vec3(0.3, 0.32, 0.34), sl * 0.6);
  }
}
// by day a wall takes its own colour: its frame is the tower's vertex colour shaded by the atlas, its glass its raw tint, lit (not the frame's
// colour dimmed by the glass). At night (fNight 1) the diffuse is what the map step left, as before; between, they mix
// far off a pane is its dark tint, and the emissive step adds the sky it mirrors (lowMirM), as High's glass reads at a distance
vec3 lowFrameD = vColor.rgb * lowShade;
float lowFarD = smoothstep(${LOW_FAR.near}.0, ${LOW_FAR.far}.0, length(vViewPosition));
float lowRibD = 1.0 - step(0.001, abs(vLowLook.w - ${RIB_WIN[1]}));
// a band's glass: the dark room behind its half-mirror, its curtains or blinds pale, on slim dark mullions (lowRibC). It keeps its dark at
// any range, as base's bands do (a ribbon is half the wall: it reads as stripes, not navy); its cover goes to its mean far off
vec3 lowRibFab = mix(vec3(0.42, 0.43, 0.44), vec3(0.62, 0.57, 0.5), step(5.5, vLowKind) * step(vLowKind, 6.5)) * lowRibC.z;
vec3 lowRibGl = mix(vLowTint * ${LOW_RIB_GLASS} + lowRibFab * (${RIB_FABRIC} * lowRibC.y), vec3(0.03), lowRibC.x) * (1.0 - lowRibC.w);
vec3 lowGlassD = mix(mix(vLowTint * ${LOW_DAY_GLASS}, vLowTint * ${LOW_FAR_GLASS}, lowFarD), lowRibGl, lowRibD);
// far off the pane's place is the analytic window (its edge the pixel's width), not the atlas's mean: a far tower keeps its rows of windows
float lowGlassF = mix(lowGlassM, lowWinMask() * vLowFac, lowFarD * (1.0 - lowRibD));
vec3 lowDayWall = mix(lowFrameD, lowGlassD, lowGlassF);
lowMirM = lowGlassF * lowFarD * (1.0 - lowRibD) * vLowFac * (1.0 - fNight);
diffuseColor.rgb = mix(diffuseColor.rgb, mix(lowDayWall, diffuseColor.rgb, fNight), vLowFac);`;

/** In the emissive map's place: the lit rooms and the live glows by night, the far panes' mirrored sky by day. */
export const LOW_FRAG_EMISSIVE = `{
  // the walls' lit rooms, and each kind's live glow at facadeMaterial's night strength (LED band, flood, beacon, lantern, sign). Both are
  // scaled by the night, so nothing shows by day
  vec3 lowGlow = vec3(0.0);
  if (vLowKind == 5.0) lowGlow = vColor.rgb * 2.22 * pow(vLowWide, 0.6);
  else if (vLowKind == 9.0) lowGlow = vColor.rgb * (0.12 + 1.5 * exp(-3.0 * clamp((vLowY - vLowLook.y) / max(vLowLook.z, 1.0), 0.0, 1.0)));
  else if (vLowKind == 3.0) lowGlow = vec3(1.0, 0.06, 0.03) * 9.0 * vLowWide * mix(0.55, 1.0, 0.5 + 0.5 * sin(6.2831853 * (fTime / 3.5 + vLowSeed)));
  else if (vLowKind == 4.0) lowGlow = vColor.rgb * (1.0 + vLowLook.w) * 0.75 * (0.2 + 0.9 * exp(-3.0 * clamp((vLowFuv.y - vLowLook.y) / max(vLowLook.z, 1.0), 0.0, 1.0)));
  else if (vLowKind == 8.0) lowGlow = lowSign;
  // every wall's rooms at night are High's, window by window (lowRibLight), on its glass: near, the atlas's pane (its mask, so the light
  // sits in the window the day map draws); from LOW_FAR.near to LOW_FAR.far, High's own window (lowRibGlass), as a band's wall is at any
  // range. The frame round a lit window catches a little of its light, and the street's lamps wash the walls' foot, as High's. A building
  // with a head light floods its walls up from that height. The mix is smooth, with no branch on the distance, so the derivatives stay in
  // uniform control flow (by day fNight is 0 and the whole term is 0: the hashes are skipped, one uniform branch)
  vec3 lowLit = vec3(0.0);
  if (fNight > 0.0) {
    float lowFar = smoothstep(${LOW_FAR.near}.0, ${LOW_FAR.far}.0, length(vViewPosition));
    float lowRib = 1.0 - step(0.001, abs(vLowLook.w - ${RIB_WIN[1]}));
    vec2 lowRg2 = lowRibUv(), lowRfw = lowRibFw();
    float lowRg = lowRibGlass() * (1.0 - lowRibC.x);
    float lowGm = mix(mix(lowGlassM, lowRg, lowFar), lowRg, lowRib);
    if (vLowFac > 0.5) {
      vec3 lowV = inverseTransformDirection(normalize(-vViewPosition), viewMatrix), lowN = inverseTransformDirection(normal, viewMatrix);
      lowLit = lowRibLight(lowRg2, lowRfw, lowRibC, lowV, lowN) * lowGm;
      lowLit += vColor.rgb * lowShade * (lowRibLamp + vec3(1.0, 0.72, 0.45) * 0.45 * exp(-vLowFuv.y / 6.0)) * (1.0 - lowGm);
      if (vLowWashY.y > 0.0) {
        float lowK = clamp((vLowY - vLowWashY.x) / (vLowWashY.y - vLowWashY.x), 0.0, 1.0);
        lowLit += vLowWash * lowK * lowK * mix(1.0, 0.4, lowGm);
      }
    }
  }
  // by day a far pane mirrors the sky: the horizon through High's mirror tint (its pane hash at its mean), white at a grazing look. Under
  // the roof line across the street (High's: it wanders along it) the pane mirrors the walls there, in shade or in the sun as they face, or
  // the road: a low block's glass reads grey, a tower's head the sky
  vec3 lowMir = vec3(0.0);
  if (lowMirM > 0.0) {
    float lowFr = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 5.0);
    vec3 lowMt = vLowTint / max(max(vLowTint.r, vLowTint.g), max(vLowTint.b, 1e-3));
    vec3 lowV = inverseTransformDirection(normalize(-vViewPosition), viewMatrix), lowN = inverseTransformDirection(normal, viewMatrix), lowR = reflect(lowV, lowN);
    vec2 lowRp = vec2(vLowFuv.x, vLowY) + vec2(dot(lowR, vec3(lowN.z, 0.0, -lowN.x)), lowR.y) / max(dot(lowR, lowN), 0.1) * (abs(lowN.x) > 0.5 ? 32.0 : 24.0);
    float lowHit = 1.0 - smoothstep(-0.7, 0.7, lowRp.y - 13.0 - 32.0 * lowNoise(vec2(lowRp.x / 34.0, vLowSeed * 0.37)));
    vec3 lowAcross = mix((fHor * 0.3 + fSunCol * max(dot(fSun, -lowN), 0.0) * 0.26) * 0.9, fHor * 0.09, 1.0 - smoothstep(-0.4, 0.4, lowRp.y));
    vec3 lowSkyM = mix(mix(vec3(0.3), lowMt * 0.75, vLowMetal * 0.9), vec3(1.0), lowFr) * fHor * ${LOW_FAR_MIRROR.toFixed(3)};
    vec3 lowWallM = mix(mix(vec3(0.145), vLowTint * 1.7, vLowMetal * 0.9), vec3(1.0), lowFr) * lowAcross;
    lowMir = mix(lowSkyM, lowWallM, lowHit) * lowMirM;
  }
  totalEmissiveRadiance = emissive * ((lowLit * vLowFac * vLowNight + lowGlow) * fNight + lowMir);
}`;
