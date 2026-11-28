// What every shared builder starts from: the shadow flags of a new object, and an extrusion whose holes wind right. `geometry.ts` re-exports both.
import { ExtrudeGeometry, Path, ShapeUtils } from 'three';
import type * as threeTypes from 'three';
import { SEG } from '@/core/render/three/lowpoly';

/** A new object that casts and receives shadows, unless `shadow` is false. */
export function place<T extends threeTypes.Object3D>(o: T, shadow = true): T {
  if (shadow) {
    o.castShadow = true;
    o.receiveShadow = true;
  }
  return o;
}

/**
 * A shape extruded, its holes wound against its outline first. ExtrudeGeometry turns a hole only when it turns the outline: a hole that winds
 * the same way as a clockwise outline gets walls that face into the material, so they are culled and the background shows through the
 * opening's sides. Every extrusion with holes goes through here.
 */
export function extrude(s: threeTypes.Shape, o: threeTypes.ExtrudeGeometryOptions = {}): ExtrudeGeometry {
  const seg = o.curveSegments ?? SEG.curveRound,
    cw = ShapeUtils.isClockWise(s.getPoints(seg));
  s.holes = s.holes.map((h) => {
    const p = h.getPoints(seg);
    return ShapeUtils.isClockWise(p) === cw ? new Path(p.toReversed()) : h;
  });
  return new ExtrudeGeometry(s, o);
}
