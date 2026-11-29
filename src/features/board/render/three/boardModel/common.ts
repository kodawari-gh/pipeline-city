// Small helpers of the board model's parts (boardmodel3d.ts).
import type * as threeTypes from 'three';
import type * as geometryTypes from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { light } from '../fans3d';
import type * as fans3dTypes from '../fans3d';

export const grow = (r: geometryTypes.RectLike, e: number): geometryTypes.RectLike => ({
  x: r.x - e,
  y: r.y - e,
  w: r.w + 2 * e,
  h: r.h + 2 * e,
});

export interface LampLook {
  color: number;
  k?: number;
}

/** A lamp lit as a running board shows it; `lamps` gets its light, which a live machine drives with its power. */
export function lamp(lamps: fans3dTypes.Spin[], { color, k = 2.2 }: LampLook): threeTypes.MeshStandardMaterial {
  const m = mat(0x13_15_18, { emissive: color, emissiveIntensity: k, roughness: 0.35 });
  lamps.push(light(m, color, k));
  return m;
}
