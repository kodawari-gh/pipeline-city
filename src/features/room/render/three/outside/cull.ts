// What of the city is drawn (`view.ts`): only what the camera sees, cut again once it has moved; on a frame that draws the sun's map, also
// what its box holds: what is behind the camera casts into it. What is outside both casts into neither (CITY-08: the whole city was placed,
// 4.0 M triangles a frame at High, not 0.47 M).
import { Frustum, Matrix4 } from 'three';
import type * as threeTypes from 'three';
import type { Fleet } from './cars';
import { GRID } from './plan';
import type { Sweep } from './sweep';
import { nearly } from './windowbox';

export interface CutFrame {
  cam: threeTypes.PerspectiveCamera;
  sun: threeTypes.DirectionalLight;
  /** The frame draws the sun's shadow map. */
  shadowNow: boolean;
  sweeps: readonly Sweep[];
  fleet: Fleet;
}

export class Cull {
  /** What the picture's camera sees: the buildings, the trees and the cars out of it are not drawn (`sweep.ts`, `Fleet.update`). */
  private readonly seen = new Frustum();
  private readonly seenOf = new Matrix4();
  /** The sun's shadow box, for a frame that draws its map. */
  private readonly sunBox = new Frustum();
  private readonly sunOf = new Matrix4();
  /** The camera's view at the last cut, and whether that cut kept all of it (for the sun's shadows). */
  private readonly cutOf = new Matrix4();
  private cutAll = false;

  private sunSees(sun: threeTypes.DirectionalLight): Frustum {
    sun.updateMatrixWorld();
    sun.target.updateMatrixWorld();
    sun.shadow.updateMatrices(sun);
    const sc = sun.shadow.camera;
    return this.sunBox.setFromProjectionMatrix(this.sunOf.multiplyMatrices(sc.projectionMatrix, sc.matrixWorldInverse));
  }

  /** Cuts the city to the frame; returns what the camera sees. */
  cut({ cam, sun, shadowNow, sweeps, fleet }: CutFrame): Frustum {
    const { seen } = this;
    seen.setFromProjectionMatrix(this.seenOf.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const also = shadowNow ? this.sunSees(sun) : undefined;
    if (shadowNow || this.cutAll || !nearly(this.seenOf, this.cutOf)) {
      for (const s of sweeps) {
        s.cut(seen, also);
      }
      fleet.park(seen, { x: GRID.av0, z: 0 }, also);
      this.cutOf.copy(this.seenOf);
      this.cutAll = shadowNow;
    }
    return seen;
  }
}
