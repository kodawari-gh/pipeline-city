// The room's baked bounce at run time (`src/features/room/light.md`, "Offline bakes"; T180). `npm run bake` (`tools/bake/`) bakes each light
// group's indirect light (the window's: all of it) into one atlas over the room's still meshes: a lightmap a group, at the group's full power.
// `LightmapMix` sums them by the groups' live levels into one lightmap, only when the light changes (a lamp's switch, a step of the evening, a
// tenth of an hour). The receivers take it as their whole indirect diffuse light (`lightmapped`), in place of the probe's, which stays for
// their reflections and for all that moves. The game finds a receiver by its geometry's hash (`meshHash`): a mesh the bake does not know (the
// room's code changed since the bake) keeps the probe, and the dev build warns.
import {
  AddEquation,
  Color,
  CustomBlending,
  HalfFloatType,
  LinearFilter,
  Mesh,
  OneFactor,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector3,
  WebGLRenderTarget,
} from 'three';
import type * as threeTypes from 'three';
import { startPrograms } from './compile';
import type * as compileTypes from './compile';
import type { Bake } from './lightmapbake';

export { STAND_IN_DECAY, applyLightmap, lightmapped } from './lightmapapply';
export { keyFrames, loadBake, loadDirect } from './lightmapbake';
export type { Bake, BakeManifest } from './lightmapbake';
export { MIN_AREA, framed, hasAo, meshHash, shown, solid } from './lightmapmesh';

const MIX_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

// one group's lightmap decoded (RGBM over the square root: scale times the square of rgb times a; `k` holds the scale and the level), added
// texel for texel: the target is the atlas's size, and the maps' row 0 is the atlas's top
const MIX_FRAG = /* glsl */ `
uniform sampler2D map;
uniform vec3 k;
varying vec2 vUv;
void main() {
  vec4 t = texture2D(map, vec2(vUv.x, 1.0 - vUv.y));
  vec3 e = t.rgb * t.a;
  gl_FragColor = vec4(k * e * e, 1.0);
}`;

// a capped lamp group's direct light: one channel (`sel`) of a packed map, the square root of the light; `k` holds its scale, hue and level
const DIRECT_FRAG = /* glsl */ `
uniform sampler2D map;
uniform vec3 k;
uniform vec3 sel;
varying vec2 vUv;
void main() {
  float e = dot(texture2D(map, vec2(vUv.x, 1.0 - vUv.y)).rgb, sel);
  gl_FragColor = vec4(k * e * e, 1.0);
}`;

/** A mix program's uniforms that change from group to group: the map read and `k` (and `sel` for the direct light's). */
interface MixUniforms {
  map: { value: threeTypes.Texture | null };
  k: { value: Vector3 };
}

const mixUniforms = (): MixUniforms => ({ map: { value: null }, k: { value: new Vector3() } });

/** A lamp group's baked lead intensity; 1 for a group that holds none. */
const leadOf = ({ lead }: { lead?: number }): number =>
  lead === undefined || lead === 0 || Number.isNaN(lead) ? 1 : lead;

/** The groups' lightmaps summed by their live levels into one, the receivers' light map (`texture`, on their `uv1`). */
export class LightmapMix {
  readonly texture: threeTypes.Texture;
  private readonly rt: WebGLRenderTarget;
  private readonly scene = new Scene();
  private readonly cam = new OrthographicCamera();
  private readonly mat: ShaderMaterial;
  private readonly directMat: ShaderMaterial;
  private readonly uniforms = mixUniforms();
  private readonly directUniforms = { ...mixUniforms(), sel: { value: new Vector3() } };
  private readonly quad: Mesh;

  constructor(private readonly bake: Bake) {
    const { width, height } = bake.manifest;
    this.rt = new WebGLRenderTarget(width, height, {
      type: HalfFloatType,
      depthBuffer: false,
      magFilter: LinearFilter,
      minFilter: LinearFilter,
      generateMipmaps: false,
    });
    this.texture = this.rt.texture;
    this.texture.channel = 1;
    this.mat = new ShaderMaterial({
      uniforms: { ...this.uniforms },
      vertexShader: MIX_VERT,
      fragmentShader: MIX_FRAG,
      blending: CustomBlending,
      blendEquation: AddEquation,
      blendSrc: OneFactor,
      blendDst: OneFactor,
      depthTest: false,
      depthWrite: false,
    });
    this.directMat = new ShaderMaterial({
      uniforms: { ...this.directUniforms },
      vertexShader: MIX_VERT,
      fragmentShader: DIRECT_FRAG,
      blending: CustomBlending,
      blendEquation: AddEquation,
      blendSrc: OneFactor,
      blendDst: OneFactor,
      depthTest: false,
      depthWrite: false,
    });
    this.quad = new Mesh(new PlaneGeometry(2, 2), this.mat);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  /** Starts linking the mix's two programs (`compile.ts`): the sum of the groups and the direct light's. The first `mix` would link them at the first draw. */
  startPrograms(r: threeTypes.WebGLRenderer): compileTypes.Program[] {
    const was = this.quad.material,
      out: compileTypes.Program[] = [];
    for (const m of [this.mat, this.directMat]) {
      this.quad.material = m;
      out.push(...startPrograms(r, this.quad, { cam: this.cam }));
    }
    this.quad.material = was;
    return out;
  }

  /** Does the bake hold, loaded, the direct light of the lamp group `id` (`loadDirect`)? */
  hasDirect(id: string): boolean {
    return Boolean(this.bake.direct) && Boolean(this.bake.manifest.direct?.groups.some((g) => g.id === id));
  }

  /**
   * Sums the groups into `texture`, each by its level (a colour, or one number for all three): a lamp group's level is its lead light's live
   * intensity (taken over the baked one, `lead`), any other's its multiplier. A group with no level adds nothing.
   * `direct`: the same level for each lamp group whose lights are out of the scene (times the share of them that are): its direct light is
   * added too, where the bake holds it (`hasDirect`).
   */
  mix(
    renderer: threeTypes.WebGLRenderer,
    levels: ReadonlyMap<string, number | Color>,
    direct?: ReadonlyMap<string, number>,
  ): void {
    const was = renderer.getRenderTarget(),
      clear = renderer.getClearColor(new Color()),
      alpha = renderer.getClearAlpha(),
      auto = renderer.autoClear;
    renderer.setRenderTarget(this.rt);
    renderer.setClearColor(0x00_00_00, 1);
    renderer.clear(true, false, false);
    renderer.autoClear = false;
    const k = this.uniforms.k.value;
    for (const g of this.bake.manifest.groups) {
      const l = levels.get(g.id),
        map = this.bake.maps.get(g.id);
      if (l === undefined || !map) {
        continue;
      }
      const s = g.scale / (g.kind === 'lamp' ? leadOf(g) : 1);
      if (typeof l === 'number') {
        k.setScalar(l * s);
      } else {
        k.set(l.r * s, l.g * s, l.b * s);
      }
      if (Math.max(k.x, k.y, k.z) <= 0) {
        continue;
      }
      this.uniforms.map.value = map;
      renderer.render(this.scene, this.cam);
    }
    if (direct) {
      this.mixDirect(renderer, direct);
    }
    renderer.autoClear = auto;
    renderer.setClearColor(clear, alpha);
    renderer.setRenderTarget(was);
  }

  /** Adds the direct light's maps (a channel of a shared map each) at their `direct` levels, into the target `mix` has set. */
  private mixDirect(renderer: threeTypes.WebGLRenderer, direct: ReadonlyMap<string, number>): void {
    const maps = this.bake.direct,
      u = this.directUniforms;
    if (!maps) {
      return;
    }
    this.quad.material = this.directMat;
    for (const g of this.bake.manifest.direct?.groups ?? []) {
      const l = direct.get(g.id) ?? 0,
        map = maps[g.map];
      if (l <= 0 || !map) {
        continue;
      }
      const s = (l * g.scale) / leadOf(g);
      u.k.value.set(g.colour[0] * s, g.colour[1] * s, g.colour[2] * s);
      u.sel.value.set(g.channel === 0 ? 1 : 0, g.channel === 1 ? 1 : 0, g.channel === 2 ? 1 : 0);
      u.map.value = map;
      renderer.render(this.scene, this.cam);
    }
    this.quad.material = this.mat;
  }

  /** Frees the target and the quad (the bake's maps are the page's: a room built again shares them). */
  dispose(): void {
    this.rt.dispose();
    this.mat.dispose();
    this.directMat.dispose();
    this.quad.geometry.dispose();
  }
}
