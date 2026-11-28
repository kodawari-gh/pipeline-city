// The still depth pictures of the lights' shadow maps, for the shadow cache (shadows.ts): made, copied into a map, dropped.
import { DepthFormat, DepthTexture, RedFormat, UnsignedByteType, UnsignedIntType, WebGLRenderTarget } from 'three';
import type * as threeTypes from 'three';
import type { Light } from './shadowbounds';

interface Still {
  rt: WebGLRenderTarget;
  /** The still casters it holds (`ShadowCache`'s count); -1: out of date. */
  epoch: number;
}

const sameSize = (a: threeTypes.RenderTarget, b: threeTypes.RenderTarget): boolean =>
  a.width === b.width && a.height === b.height;

function free(rt: WebGLRenderTarget): void {
  rt.depthTexture?.dispose();
  rt.dispose();
}

export class StillPictures {
  private readonly pictures = new Map<Light, Still>();

  constructor(private readonly r: threeTypes.WebGLRenderer) {}

  /** `l`'s still picture, if it is of `epoch` and its map's size. */
  current(l: Light, map: threeTypes.RenderTarget, epoch: number): WebGLRenderTarget | undefined {
    const s = this.pictures.get(l);
    return s?.epoch === epoch && sameSize(s.rt, map) ? s.rt : undefined;
  }

  /** `l`'s still picture, made or resized to its map, marked as of `epoch`. */
  at(l: Light, map: threeTypes.RenderTarget, epoch: number): WebGLRenderTarget {
    let s = this.pictures.get(l);
    if (!s || !sameSize(s.rt, map)) {
      if (s) {
        free(s.rt);
      }
      // only the depth is copied: the colour buffer is the smallest that makes the target whole
      const depth = new DepthTexture(map.width, map.height, UnsignedIntType);
      depth.format = DepthFormat;
      s = {
        rt: new WebGLRenderTarget(map.width, map.height, {
          format: RedFormat,
          type: UnsignedByteType,
          depthTexture: depth,
        }),
        epoch: -1,
      };
      this.r.initRenderTarget(s.rt);
      this.pictures.set(l, s);
    }
    s.epoch = epoch;
    return s.rt;
  }

  /** Copies the depth of `from` into `to`. */
  copy(from: threeTypes.RenderTarget, to: threeTypes.RenderTarget): void {
    const source = from.depthTexture,
      target = to.depthTexture;
    if (!source || !target) {
      throw new Error('a shadow map to copy has no depth texture');
    }
    this.r.state.setScissorTest(false);
    this.r.state.buffers.depth.setMask(true);
    this.r.copyTextureToTexture(source, target);
  }

  /** `l`'s still picture is out of date. */
  expire(l: Light): void {
    const s = this.pictures.get(l);
    if (s) {
      s.epoch = -1;
    }
  }

  drop(l: Light): void {
    const s = this.pictures.get(l);
    if (s) {
      free(s.rt);
      this.pictures.delete(l);
    }
  }

  clear(): void {
    for (const s of this.pictures.values()) {
      free(s.rt);
    }
    this.pictures.clear();
  }
}
