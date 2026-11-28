// The Low city's facade: a cheap Lambert in place of `facadeMaterial`'s per-pixel shader (`towers/facade.ts`), which keeps High. Its day map is an
// atlas of bay × storey cells, linear albedo with the AO baked in (the window's reveals, the slab's shadow over it, the sill). A cell repeats
// per bay; each wall picks its cells by its seed. The map is built once, in JS, so it exists without a canvas. At night its rooms are High's,
// window by window on High's grid (`lowRibLight`), the emissive, scaled live by the facade's night uniform.
import { Color, MeshLambertMaterial, ShaderChunk, Vector3 } from 'three';
import { LOW_LAMPS } from './lowconsts';
import { LOW_FRAG_COLOR, LOW_FRAG_EMISSIVE, LOW_FRAG_LAMPS, LOW_FRAG_MAP } from './lowglslbody';
import { LOW_FRAG_HEAD } from './lowglslhead';
import { LOW_FRAG_RIB } from './lowglslrib';
import { LOW_VERT_BODY, LOW_VERT_HEAD } from './lowglslvert';
import { lowFacadeMaps } from './lowmaps';
import type { FacadeUniforms } from './towers/facade';

export { LOW_ANISO, LOW_DAY_GLASS, LOW_FAR, LOW_FAR_GLASS, LOW_FAR_MIRROR, LOW_FW, LOW_NIGHT_WALL } from './lowconsts';
export { lowFacadeMaps } from './lowmaps';

/** The lamps' live state: `k` is the lamps' intensity (0 by day), `col` their colour, `pos` their world positions (padded to LOW_LAMPS, far off). */
export interface LowLamps {
  k: { value: number };
  col: { value: Color };
  pos: { value: Vector3[] };
}

type Shader = Parameters<MeshLambertMaterial['onBeforeCompile']>[0];

function facadeUniforms(): FacadeUniforms {
  return {
    night: { value: 0 },
    time: { value: 0 },
    sun: { value: new Vector3(0, 1, 0) },
    sunCol: { value: new Color(0, 0, 0) },
    hor: { value: new Color(0, 0, 0) },
    pixel: { value: 0 },
  };
}

function lowLamps(lampAt: Vector3[]): LowLamps {
  const far = new Vector3(0, -1e5, 0);
  return {
    k: { value: 0 },
    col: { value: new Color(0xff_c9_8a) },
    pos: {
      value: Array.from({ length: LOW_LAMPS }, (_, i) => lampAt[i]?.clone() ?? far.clone()),
    },
  };
}

function bindUniforms(sh: Shader, u: FacadeUniforms, lamps: LowLamps): void {
  sh.uniforms['fNight'] = u.night;
  sh.uniforms['fTime'] = u.time;
  sh.uniforms['fHor'] = u.hor;
  sh.uniforms['fSun'] = u.sun;
  sh.uniforms['fSunCol'] = u.sunCol;
  sh.uniforms['fPixel'] = u.pixel;
  sh.uniforms['fLampK'] = lamps.k;
  sh.uniforms['fLampCol'] = lamps.col;
  sh.uniforms['fLampPos'] = lamps.pos;
}

function patchShaders(sh: Shader): void {
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', LOW_VERT_HEAD)
    .replace('#include <begin_vertex>', LOW_VERT_BODY);
  // the point lights' loop is cut from this wall's lights (`#if 0`): the scene's PointLights stay live for the street, cars and other meshes
  const noPointLights = ShaderChunk.lights_fragment_begin.replace(
    '#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )',
    '#if 0',
  );
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', `${LOW_FRAG_HEAD}\n${LOW_FRAG_RIB}`)
    .replace('#include <lights_fragment_begin>', noPointLights)
    .replace('#include <lights_fragment_end>', LOW_FRAG_LAMPS)
    .replace('#include <map_fragment>', LOW_FRAG_MAP)
    // by day the non-facade kinds take facadeMaterial's daytime diffuse, not the vertex colour (a dark LED line, pale metal, a dark sign board);
    // this runs after color_fragment, which multiplies the vertex colour in. Their glow stays on the emissive step, scaled by the night
    .replace('#include <color_fragment>', LOW_FRAG_COLOR)
    .replace('#include <emissivemap_fragment>', LOW_FRAG_EMISSIVE);
}

/** The buildings' lambert material: the baked day map times the vertex colour, High's lit rooms as its emissive. Its uniforms are `facadeMaterial`'s, so the view's updates reach it.
 * The lamps do not light it as PointLights do (the scene's PointLights skip its fragments: the point loop is cut from its lights chunk); `lamps` gives the analytic lamp term instead. */
export function lowFacadeMaterial(lampAt: Vector3[] = []): {
  mat: MeshLambertMaterial;
  u: FacadeUniforms;
  lamps: LowLamps;
} {
  const { day } = lowFacadeMaps();
  const u = facadeUniforms();
  const lamps = lowLamps(lampAt);
  const mat = new MeshLambertMaterial({
    vertexColors: true,
    map: day,
    emissive: new Color(0xff_ff_ff),
  });
  mat.onBeforeCompile = (sh) => {
    bindUniforms(sh, u, lamps);
    patchShaders(sh);
  };
  mat.customProgramCacheKey = () => 'outside-facade-low';
  return { mat, u, lamps };
}
