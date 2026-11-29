// The post chain's order and its room look (`post.ts` runs them).
import type * as localeyeTypes from './localeye';

/** How much a view `height` world units tall is a room view: 0 at the board view and closer, 1 from the room's overview out. */
export const roomness = (height: number): number => Math.min(1, Math.max(0, (height - 9000) / 20_000));

/**
 * The room's look over the picture, in its own light (before the tone mapping): the corners a little darker, as a lens's fall-off, and the
 * shadows a little warmer. `k` (`roomness`) fades it out toward the board view, where a part must read to the corners. The eye takes it in
 * its grid and its finish (`LocalEye`): it was a full-screen pass of its own.
 */
export const grade = (): localeyeTypes.Look & { uniforms: { k: { value: number } } } => ({
  glsl: /* glsl */ `
    uniform float k;
    vec3 look(vec3 c, vec2 uv) {
      vec2 d = uv - 0.5;
      float edge = 1.0 - 0.34 * smoothstep(0.25, 1.0, dot(d, d) * 2.0);
      float y = dot(c, vec3(0.2126, 0.7152, 0.0722));
      vec3 warm = mix(vec3(1.07, 1.0, 0.9), vec3(1.0), smoothstep(0.0, 0.5, y));
      return c * mix(vec3(1.0), warm * edge, k);
    }`,
  uniforms: { k: { value: 1 } },
});

/** A step of the post chain, in its order (`steps`). `eye`: the eye's three small passes (a quarter of the picture, its grid, the blur). */
export type Step = 'scene' | 'ao' | 'copy' | 'outline' | 'bloom' | 'eye' | 'finish';

/**
 * The chain's steps for what is on. The scene's target holds its depth and its samples; the AO (which copies the picture as it blends), or a
 * copy where only the outline or the bloom runs, puts the picture in a target they can draw on. The bloom comes before the outline, so the
 * bright edge does not feed the bloom. The finish draws to the screen. All but `eye` are full-screen passes; `outline` and `bloom` each draw
 * some smaller ones too.
 */
export function steps(on: { ao: boolean; outline: boolean; bloom: boolean; eye: boolean }): Step[] {
  const s: Step[] = ['scene'];
  if (on.ao) {
    s.push('ao');
  } else if (on.outline || on.bloom) {
    s.push('copy');
  }
  if (on.bloom) {
    s.push('bloom');
  }
  if (on.outline) {
    s.push('outline');
  }
  if (on.eye) {
    s.push('eye');
  }
  s.push('finish');
  return s;
}
