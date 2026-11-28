// The post chain's own passes and their settings (`post.ts` runs them): the scene draw, the ambient occlusion on the scene's depth, the
// outline of the picked part (`postoutline.ts`) and the bloom.
import {
  DepthTexture,
  HalfFloatType,
  NoBlending,
  ShaderMaterial,
  UniformsUtils,
  Vector2,
  WebGLRenderTarget,
} from 'three';
import type * as threeTypes from 'three';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { CopyShader } from 'three/addons/shaders/CopyShader.js';

export { PickOutline } from './postoutline';

/** What a chain is made for: the scene, its camera and the size in CSS pixels. */
export interface ChainFrame {
  scene: threeTypes.Scene;
  camera: threeTypes.PerspectiveCamera;
  w: number;
  h: number;
}

/** A material that draws `source`'s texture over the whole of what it draws on: no blend and no depth. */
export function copyMaterial(): { material: ShaderMaterial; source: { value: unknown } } {
  const uniforms = UniformsUtils.clone(CopyShader.uniforms),
    material = new ShaderMaterial({
      ...CopyShader,
      uniforms,
      blending: NoBlending,
      depthTest: false,
      depthWrite: false,
    });
  return { material, source: uniforms.tDiffuse };
}

/** Draws the scene into a target of its own: the multisampling and the depth stay here, so the screen passes after it pay for neither. */
export class ScenePass extends RenderPass {
  readonly target: WebGLRenderTarget;
  /** The target's depth, which the occlusion and the outline read. */
  readonly depth: DepthTexture;
  private readonly copy: ShaderMaterial;
  private readonly quad: FullScreenQuad;

  constructor({ scene, camera, w, h }: ChainFrame) {
    super(scene, camera);
    this.depth = new DepthTexture(w, h);
    this.target = new WebGLRenderTarget(w, h, {
      type: HalfFloatType,
      samples: 4,
      depthTexture: this.depth,
    });
    const { material, source } = copyMaterial();
    source.value = this.target.texture;
    this.copy = material;
    this.quad = new FullScreenQuad(material);
  }

  override setSize(w: number, h: number): void {
    this.target.setSize(w, h);
  }

  override dispose(): void {
    this.target.depthTexture?.dispose();
    this.target.dispose();
    this.copy.dispose();
    this.quad.dispose();
  }

  /** Draws the scene into its target. */
  draw(renderer: threeTypes.WebGLRenderer): void {
    this.render(renderer, this.target, this.target, 0, false);
  }

  /** Copies the picture to `to`, for the passes that draw on it: they cannot draw on a target whose depth they read, nor on multisamples. */
  copyTo(renderer: threeTypes.WebGLRenderer, to: WebGLRenderTarget): void {
    renderer.setRenderTarget(to);
    this.quad.render(renderer);
  }
}

/** The occlusion's size against the picture's, each axis: a quarter of the pixels. Its radii are in its own texels, so they scale with it. */
export const AO_SCALE = 0.5;
/**
 * The occlusion's blend at full size. The half-size occlusion is read at the four texels round each pixel, each weighed by its bilinear share and
 * by how near its depth is to the pixel's (`tDepth`: the scene's depth, full size), so no occlusion bleeds over an edge. Where no texel's depth
 * is near (a sharp edge), the bilinear share alone keeps the blend whole. `intensity` mixes it toward white, as three's blend does.
 * A NaN or Inf sum gives white (no occlusion) for that pixel: one bad value would otherwise blank the frame (Medium, 0.75 scale).
 */
const AO_UPSAMPLE = /* glsl */ `
  #include <packing>
  uniform sampler2D tDiffuse;
  uniform sampler2D tDepth;
  uniform vec2 aoSize;
  uniform vec2 cameraNearFar;
  uniform float intensity;
  varying vec2 vUv;
  float viewZ(vec2 uv) { return -perspectiveDepthToViewZ(texture2D(tDepth, uv).r, cameraNearFar.x, cameraNearFar.y); }
  void main() {
    float z0 = viewZ(vUv);
    vec2 q = vUv * aoSize - 0.5, b = floor(q), f = q - b;
    vec4 sum = vec4(0.0);
    float wsum = 0.0;
    for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) {
      vec2 uv = (b + vec2(float(i), float(j)) + 0.5) / aoSize;
      float wb = (i == 0 ? 1.0 - f.x : f.x) * (j == 0 ? 1.0 - f.y : f.y);
      float dz = abs(viewZ(uv) - z0) / max(z0, 1e-3);
      float w = wb * (max(1.0 - dz * 50.0, 0.0) + 1e-3);
      sum += w * texture2D(tDiffuse, uv);
      wsum += w;
    }
    vec4 texel = sum / wsum;
    if (any(isnan(texel)) || any(isinf(texel))) texel = vec4(1.0);
    gl_FragColor = vec4(mix(vec3(1.0), texel.rgb, intensity), texel.a);
  }`;

/** The passes whose levels the graphics settings set. */
export interface Passes {
  ao: GTAOPass;
  bloom: UnrealBloomPass;
}

/** The occlusion pass and its blend's uniforms that change: the camera's near and far planes, and the occlusion's size. */
export interface Occlusion {
  ao: GTAOPass;
  nearFar: { value: Vector2 };
  aoSize: { value: Vector2 };
}

/**
 * The ambient occlusion on the scene's `depth`, blended at full size (`AO_UPSAMPLE`). `nearFar` is the blend's uniform for the camera's near
 * and far planes: the camera moves them with the distance.
 */
export function occlusion(chain: ChainFrame, depth: DepthTexture): Occlusion {
  const { scene, camera, w, h } = chain,
    ao = new GTAOPass(scene, camera, w, h, { depthTexture: depth }); // no normals given: it works them out from the depth, so it draws no scene
  ao.updateGtaoMaterial({ radius: 900, distanceExponent: 1.4, thickness: 600, scale: 1.2 });
  ao.updatePdMaterial({ radius: 4 * AO_SCALE });
  ao.blendIntensity = 0.85;
  const blend = ao.blendMaterial,
    nearFar = { value: new Vector2(camera.near, camera.far) },
    aoSize = { value: new Vector2(1, 1) };
  blend.fragmentShader = AO_UPSAMPLE;
  blend.uniforms['tDepth'] = { value: depth };
  blend.uniforms['aoSize'] = aoSize;
  blend.uniforms['cameraNearFar'] = nearFar;
  return { ao, nearFar, aoSize };
}

/** The ambient occlusion's samples at each level (0: the pass is off; 16 is the pass's own default). */
const AO_LEVELS = [0, 8, 16, 32];
/** The bloom's strength at each level (0: the pass is off). */
const BLOOM_LEVELS = [0, 0.12, 0.2];

/** Puts the occlusion and the bloom at the graphics settings' levels. */
export function setLevels(passes: Passes, level: { ao: number; bloom: number }): void {
  const { ao, bloom } = passes,
    samples = AO_LEVELS[level.ao] ?? 0;
  ao.enabled = samples > 0;
  if (samples) {
    ao.updateGtaoMaterial({ samples });
    ao.updatePdMaterial({ samples });
  }
  const strength = BLOOM_LEVELS[level.bloom] ?? 0;
  bloom.enabled = strength > 0;
  bloom.strength = strength;
}

/** The bloom, with a tight halo (radius 0.3) and a high threshold (1.6): only the real emitters pass it, not the lit walls and the shades. */
export function emitterBloom(w: number, h: number): UnrealBloomPass {
  const bloom = new UnrealBloomPass(new Vector2(w, h), 0.2, 0.3, 1.6);
  // A lamp's glint at some angles overflows the half-float target (Inf, then NaN in the blur): one such pixel blanks the whole frame. The
  // high-pass reads a sane colour: a NaN or Inf becomes black, and a bright pixel is capped at 4 (a tiny very bright pixel flickers and
  // blooms into a firefly).
  const hp = bloom.materialHighPassFilter;
  hp.fragmentShader = hp.fragmentShader.replace(
    'vec4 texel = texture2D( tDiffuse, vUv );',
    'vec4 texel = texture2D( tDiffuse, vUv );\n\t\t\ttexel = any( isnan( texel ) ) || any( isinf( texel ) ) ? vec4( 0.0, 0.0, 0.0, 1.0 ) : min( texel, vec4( 4.0 ) );',
  );
  return bloom;
}
