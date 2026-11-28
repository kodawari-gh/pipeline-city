// The city's soft glow (`view.ts`): the light a night photo spreads round every bright thing. The picture's bright parts go down a chain of
// targets, each half the last and blurred on the way, then back up it, each step added to the sharper one above. So a lit window has a tight
// halo, a lit street a wide one. The window's quad adds the result to the picture.
import { AdditiveBlending, HalfFloatType, NoBlending, ShaderMaterial, Vector2, WebGLRenderTarget } from 'three';
import type * as threeTypes from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

/** The chain's length: its last target is 1/32 of the picture each way. */
const LEVELS = 5;
/** Under the first the picture adds nothing to the glow, over the second all of it. */
const LOW = '0.45',
  HIGH = '1.3';

const VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

// `fr`: the share of the source its picture fills (the targets only grow); `px`: the source's texel. A tap stays in the picture
const TAP = /* glsl */ `
uniform sampler2D src;
uniform vec2 fr, px;
varying vec2 vUv;
vec3 tap(float x, float y) { return texture2D(src, min(vUv * fr + vec2(x, y) * px, fr - 0.5 * px)).rgb; }`;

/** The first step: the bright parts. A stray glint is held down, so it does not flash a whole halo. */
const BRIGHT = /* glsl */ `${TAP}
vec3 safe(vec3 c) { return min(max(c, vec3(0.0)), vec3(4.0)); }
void main() {
  vec3 c = (safe(tap(-1.0, -1.0)) + safe(tap(1.0, -1.0)) + safe(tap(-1.0, 1.0)) + safe(tap(1.0, 1.0))) * 0.25;
  gl_FragColor = vec4(c * smoothstep(${LOW}, ${HIGH}, max(c.r, max(c.g, c.b))), 1.0);
}`;

const DOWN = /* glsl */ `${TAP}
void main() {
  gl_FragColor = vec4((tap(0.0, 0.0) * 4.0 + tap(-1.0, -1.0) + tap(1.0, -1.0) + tap(-1.0, 1.0) + tap(1.0, 1.0)) / 8.0, 1.0);
}`;

const UP = /* glsl */ `${TAP}
void main() {
  vec3 side = tap(-2.0, 0.0) + tap(2.0, 0.0) + tap(0.0, -2.0) + tap(0.0, 2.0);
  vec3 corner = tap(-1.0, -1.0) + tap(1.0, -1.0) + tap(-1.0, 1.0) + tap(1.0, 1.0);
  gl_FragColor = vec4((side + corner * 2.0) / 12.0, 1.0);
}`;

const step = (fragmentShader: string, blending: threeTypes.Blending): ShaderMaterial =>
  new ShaderMaterial({
    vertexShader: VERT,
    fragmentShader,
    blending,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    uniforms: { src: { value: null }, fr: { value: new Vector2(1, 1) }, px: { value: new Vector2(1, 1) } },
  });

/** A target and the size of the picture in it. */
interface Picture {
  target: WebGLRenderTarget;
  w: number;
  h: number;
}

export class CityGlow {
  private levels: WebGLRenderTarget[] = [];
  private bright = step(BRIGHT, NoBlending);
  private down = step(DOWN, NoBlending);
  private up = step(UP, AdditiveBlending);
  private quad = new FullScreenQuad(this.bright);

  /** The glow, the size of half the picture. */
  get texture(): threeTypes.Texture | null {
    return this.levels[0]?.texture ?? null;
  }

  /** The glow of `source`'s picture: its target's first `w` by `h` pixels. */
  run(renderer: threeTypes.WebGLRenderer, source: Picture): void {
    this.fit(source.target.width, source.target.height);
    const auto = renderer.autoClear,
      sizes: [number, number][] = [];
    renderer.autoClear = false;
    let from = source;
    this.levels.forEach((target, i) => {
      const to = { target, w: Math.max(1, Math.ceil(from.w / 2)), h: Math.max(1, Math.ceil(from.h / 2)) };
      this.pass(renderer, i ? this.down : this.bright, { from, to });
      sizes.push([to.w, to.h]);
      from = to;
    });
    const level = (i: number): Picture => ({ target: this.levels[i]!, w: sizes[i]![0], h: sizes[i]![1] });
    for (let i = LEVELS - 2; i >= 0; i--) {
      this.pass(renderer, this.up, { from: level(i + 1), to: level(i) });
    }
    renderer.autoClear = auto;
  }

  private pass(
    renderer: threeTypes.WebGLRenderer,
    mat: ShaderMaterial,
    { from, to }: { from: Picture; to: Picture },
  ): void {
    const { width, height, texture } = from.target;
    mat.uniforms['src']!.value = texture;
    (mat.uniforms['fr']!.value as Vector2).set(from.w / width, from.h / height);
    (mat.uniforms['px']!.value as Vector2).set(1 / width, 1 / height);
    to.target.viewport.set(0, 0, to.w, to.h);
    to.target.scissor.set(0, 0, to.w, to.h);
    to.target.scissorTest = true;
    renderer.setRenderTarget(to.target);
    this.quad.material = mat;
    this.quad.render(renderer);
  }

  /** The chain for a picture of this size: it only changes with the picture's target. */
  private fit(w: number, h: number): void {
    const [first] = this.levels,
      tw = Math.ceil(w / 2),
      th = Math.ceil(h / 2);
    if (first && first.width === tw && first.height === th) {
      return;
    }
    for (const t of this.levels) {
      t.dispose();
    }
    this.levels = [];
    let lw = w,
      lh = h;
    for (let i = 0; i < LEVELS; i++) {
      lw = Math.max(1, Math.ceil(lw / 2));
      lh = Math.max(1, Math.ceil(lh / 2));
      this.levels.push(new WebGLRenderTarget(lw, lh, { type: HalfFloatType, depthBuffer: false }));
    }
  }

  dispose(): void {
    for (const t of this.levels) {
      t.dispose();
    }
    this.bright.dispose();
    this.down.dispose();
    this.up.dispose();
    this.quad.dispose();
  }
}
