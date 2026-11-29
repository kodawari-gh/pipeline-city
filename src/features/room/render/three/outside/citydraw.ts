// The hour's light on the city and the draw of its picture (`view.ts`).
import type * as threeTypes from 'three';
import { lightHour, sunOutside } from './hour';
import { aimCamera } from './picture';
import type * as pictureTypes from './picture';
import { GRID } from './plan';
import { SUPER } from './quad';
import type * as skyTypes from './sky';
import { ViewState } from './viewstate';
import type { Look } from './viewtypes';

export class CityDraw extends ViewState {
  protected light(hour: number, sky: skyTypes.SkyUniforms): void {
    const { scene, haze, carLight, lampLight, lamps, lowLamps, off, leaf, facade, steam, kit } = this;
    const rig = { sky, scene, haze, leaf, facade, steam, lamps, lowLamps, kit, carLight, lampLight, off };
    const g = lightHour({ ...rig, ...this.lights }, hour);
    this.quad.uniforms.glowK.value = g.glowK;
    this.mirrorAt = g.mirrorAt;
  }

  /** Sets the camera outside and what it sees: the city as of this frame. True when the frame draws the sun's shadow map. */
  protected stage({ camera, fw, fh, box, crop, size }: Look & { size: pictureTypes.PictureSize }): boolean {
    const c = this.cam,
      { sun } = this.lights;
    aimCamera(c, { camera, nearest: box.nearest, fw, fh, crop, size });
    // (at Low, half a window pixel at any scale: a thin thing grows to one pixel of the window, as High's supersampled one; a whole 1x
    // pixel each side would draw it two pixels wide, twice as bold as High's)
    const per = fh * (this.lowLamps ? SUPER : size.ss);
    this.facade.pixel.value = (2 * Math.tan((c.fov * Math.PI) / 360)) / c.zoom / per;
    this.dome.position.copy(c.position);
    // the traffic on to the frame's clock, each car placed for this eye, the signals lit
    const dt = this.ran < 0 ? 0.1 : this.clock - this.ran;
    this.ran = this.clock;
    // (a sun at 0 draws no shadow map: it waits for its first lit frame, `sunmap.ts`)
    const shadowNow = this.sunMap.due(sun.castShadow, sun.intensity);
    const seen = this.cull.cut({ cam: c, sun, shadowNow, sweeps: this.sweeps, fleet: this.fleet });
    // (the moving cars always for the eye's frustum alone: they cast no shadows in the sun's map. Their distances run from the window's point,
    // as the rings', the trees' and the parked cars' do (CITY-07): a car does not change its model when the camera moves)
    this.fleet.update(Math.max(0, dt), { x: GRID.av0, z: 0 }, seen);
    this.signals.update(this.traffic.t);
    // the leaves' light from behind, in the camera's frame
    const sd = sunOutside(this.key / 30);
    this.leaf.sunView.value.set(sd[0], sd[1], sd[2]).transformDirection(c.matrixWorldInverse);
    return shadowNow;
  }

  /** The city into its target, with the glow round its bright things. */
  protected render(
    renderer: threeTypes.WebGLRenderer,
    picture: { target: threeTypes.WebGLRenderTarget; w: number; h: number },
    shadowNow: boolean,
  ): void {
    const { target: t, w, h } = picture;
    this.lights.sun.shadow.autoUpdate = shadowNow;
    t.viewport.set(0, 0, w, h);
    t.scissor.set(0, 0, w, h);
    t.scissorTest = true;
    renderer.setRenderTarget(t);
    renderer.clear();
    renderer.render(this.scene, this.cam);
    if (this.quad.uniforms.glowK.value > 0) {
      this.glow.run(renderer, picture);
      this.quad.uniforms.tGlow.value = this.glow.texture;
    }
  }
}
