// The palette material of the palette merge (merge.ts): a copy of a PBR material that reads its colour, roughness and metalness from each
// vertex.
import { ShaderChunk } from 'three';
import type * as threeTypes from 'three';
import { DARK_METAL, NON_METAL } from './lambert';
import { lowDetail } from './detail';
import { materialKey } from './sharing';

/** The fields a palette material takes from each vertex in place of its uniforms. */
export const ON_VERTEX: ReadonlySet<string> = new Set(['color', 'roughness', 'metalness']);
const PAL_VERT = 'attribute vec3 _pc;\nattribute vec2 _prm;\nflat varying vec3 vPalC;\nflat varying vec2 vPalRM;';
const PAL_FRAG = 'flat varying vec3 vPalC;\nflat varying vec2 vPalRM;';
const DIFFUSE = 'vec4 diffuseColor = vec4( diffuse, opacity );';
/**
 * Low: a palette mesh draws as the Lambert of its source does (cheapmaterials.ts), not as PBR. A PBR program lights a black plug with a
 * specular of the sun and the room (a black cord's plug turned tan, its top edge light grey); a Lambert has none. So no specular, direct or
 * from the environment, and a metal's colour is `metalColor` (mixed toward the dark metals by its metalness, copper and gold kept), then
 * its metalness is 0. The vertices still hold the source's own values; this reads them.
 */
const dark = (c: threeTypes.Color): string => `vec3( ${c.r.toFixed(6)}, ${c.g.toFixed(6)}, ${c.b.toFixed(6)} )`;
const LOW_FRAG = `
vec3 lowMetal( vec3 c, float k ) {
  if ( k <= ${NON_METAL.toFixed(3)} ) return c;
  float mx = max( c.r, max( c.g, c.b ) ), mn = min( c.r, min( c.g, c.b ) ), d = mx - mn, l = 0.5 * ( mx + mn ), h = 0.0;
  float s = d < 1e-6 ? 0.0 : d / max( 1e-6, 1.0 - abs( 2.0 * l - 1.0 ) );
  if ( d > 1e-6 ) h = ( mx == c.r ? mod( ( c.g - c.b ) / d, 6.0 ) : mx == c.g ? ( c.b - c.r ) / d + 2.0 : ( c.r - c.g ) / d + 4.0 ) / 6.0;
  if ( s > 0.35 && ( h < 0.18 || h > 0.97 ) ) return c;
  float t = min( 1.0, pow( max( 1e-6, dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ) ), 1.0 / 2.2 ) );
  return mix( c, mix( ${dark(DARK_METAL[0])}, ${dark(DARK_METAL[1])}, t ), min( 1.0, k ) );
}`;
const LOW_SPEC = 'reflectedLight.directSpecular = vec3( 0.0 );\nreflectedLight.indirectSpecular = vec3( 0.0 );';
const ROUGH = ShaderChunk.roughnessmap_fragment.replace('= roughness;', '= vPalRM.x;');
const METAL = ShaderChunk.metalnessmap_fragment.replace('= metalness;', '= vPalRM.y;');

/** `s` with `a` replaced by `b`. Throws when `s` has no `a`. */
function sub(s: string, a: string, b: string): string {
  if (!s.includes(a)) {
    throw new Error(`palette patch: no ${a}`);
  }
  return s.replace(a, b);
}

/**
 * Patches a shader to read the colour, the roughness and the metalness from the mesh's `_pc` and `_prm` (flat: each triangle keeps its
 * mesh's values exactly). Throws when three's shader no longer has a place it patches (the mesh would draw white).
 * `keep` (Low only): the mesh keeps the machine's `pbr` merge, so it takes the High patch as it is.
 */
export function palettePatch(sh: { vertexShader: string; fragmentShader: string }, low = false, keep = false): void {
  const lowPatch = low && !keep;
  sh.vertexShader = sub(
    sub(sh.vertexShader, '#include <common>', `#include <common>\n${PAL_VERT}`),
    '#include <begin_vertex>',
    '#include <begin_vertex>\nvPalC = _pc;\nvPalRM = _prm;',
  );
  let f = sub(sh.fragmentShader, '#include <common>', `#include <common>\n${PAL_FRAG}${lowPatch ? LOW_FRAG : ''}`);
  f = sub(
    f,
    DIFFUSE,
    lowPatch
      ? 'vec4 diffuseColor = vec4( lowMetal( vPalC, vPalRM.y ), opacity );'
      : 'vec4 diffuseColor = vec4( vPalC, opacity );',
  );
  f = sub(f, '#include <roughnessmap_fragment>', ROUGH);
  f = sub(f, '#include <metalnessmap_fragment>', lowPatch ? METAL.replace('= vPalRM.y;', '= 0.0;') : METAL);
  sh.fragmentShader = lowPatch ? sub(f, '#include <aomap_fragment>', `${LOW_SPEC}\n#include <aomap_fragment>`) : f;
}

/** What a palette material draws as, less the fields on the vertices (`materialKey` of its source): two with one key draw a mesh alike. */
export const palKeys = new WeakMap<threeTypes.Material, string>();

/**
 * A copy of `src` that reads its colour, roughness and metalness from the vertices; it keeps the source's patches.
 * `pbr`: the mesh keeps High's PBR patch at Low (the machine: its metal reads by reflection, and a Lambert case interior drew flat and
 * near black, L 0.002 against High's 0.009; the GPU time is the same, 5.4 ms a board frame at 2560 x 1355).
 */
export function paletteOf(src: threeTypes.MeshStandardMaterial, pbr = false): threeTypes.MeshStandardMaterial {
  const low = lowDetail(),
    keep = low && pbr,
    m = src.clone(),
    prev = src.onBeforeCompile.bind(src);
  const key = `${src.customProgramCacheKey()}|pal${low ? '|low' : ''}${keep ? '|keep' : ''}`;
  m.color.setRGB(1, 1, 1);
  m.onBeforeCompile = (sh: threeTypes.WebGLProgramParametersWithUniforms, r: threeTypes.WebGLRenderer) => {
    prev(sh, r);
    palettePatch(sh, low, keep);
  };
  m.customProgramCacheKey = () => key;
  const pk = materialKey(src, ON_VERTEX);
  if (pk !== null) {
    palKeys.set(m, pk);
  }
  return m;
}
