// The still shapes of a fan round its z axis (fans3d.ts): its housing with the venturi and the corner posts, and the soft pads round its screws.
import { BoxGeometry, LatheGeometry, Vector2 } from 'three';
import type * as threeTypes from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FAN_SCREW, FAN_THROAT, fanFlange } from '@/core/render/three/geometry';

/** A solid of turning round the z axis from a closed outline of (radius, z) points: walk its outer wall toward +z first, so its faces look out. */
function lathe(outline: readonly (readonly [number, number])[], seg: number): threeTypes.BufferGeometry {
  const points = outline.map(([r, z]) => new Vector2(r, z)),
    solid = new LatheGeometry(points, seg).rotateX(Math.PI / 2);
  return solid.toNonIndexed();
}

/** The fan's four corners, in parts of its width. */
const CORNERS = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
] as const;

/** How a fan's housing is cut: the sides of its round, of its small rounds (the posts), and the venturi's steps on each side of its waist. */
export interface HousingCut {
  sides: number;
  small: number;
  steps?: number;
}

/** The round wall's closed outline: up its outer face, then back down the venturi (the throat narrowing to a waist round the blades). */
function venturiOutline(d: number, inner: number, steps: number): [number, number][] {
  const mouth = d * FAN_THROAT,
    waist = d * 0.456,
    wall = d * 0.49;
  const venturi: [number, number][] = [
    [wall, -inner],
    [wall, -inner * 0.92],
    [wall, inner * 0.92],
    [wall, inner],
  ];
  for (let k = steps; k >= -steps; k--) {
    const u = k / steps;
    venturi.push([waist + (mouth - waist) * u * u, u * inner]);
  }
  venturi.push([wall, -inner]);
  return venturi;
}

/** A screw post in each corner with its rib to the wall; the screw holes run right through. */
function cornerPosts(d: number, inner: number, small: number): threeTypes.BufferGeometry[] {
  const postR = d * 0.05,
    holeR = d * 0.022,
    at = d * FAN_SCREW,
    wall = d * 0.49,
    rib = wall + (Math.SQRT2 * at - postR - wall) / 2;
  const post: [number, number][] = [
    [postR, -inner],
    [postR, inner],
    [holeR, inner],
    [holeR, -inner],
    [postR, -inner],
  ];
  return CORNERS.flatMap(([x, y]) => {
    const bar = new BoxGeometry((Math.SQRT2 * at - postR - wall) * 1.2, d * 0.024, 2 * inner),
      turned = bar.toNonIndexed().rotateZ(Math.atan2(y, x));
    return [
      lathe(post, small).translate(x * at, y * at, 0),
      turned.translate((x * rib) / Math.SQRT2, (y * rib) / Math.SQRT2, 0),
    ];
  });
}

/**
 * The fan's housing, one geometry: a flange on each face, the round wall between them with its throat narrowing to a waist round the blades (a
 * venturi), and a screw post in each corner with a rib to the wall. The screw holes run right through.
 */
export function housing(d: number, depth: number, { sides, small, steps = 10 }: HousingCut): threeTypes.BufferGeometry {
  const t = Math.min(depth * 0.16, d * 0.04),
    half = depth / 2,
    inner = half - t + 1,
    low = steps < 10;
  const front = fanFlange(d, t, { sides, low }),
    back = fanFlange(d, t, { sides, low }),
    venturi = venturiOutline(d, inner, steps);
  const parts = [
    front.translate(0, 0, half - t / 2),
    back.translate(0, 0, -half + t / 2),
    lathe(venturi, sides),
    ...cornerPosts(d, inner, small),
  ];
  return mergeGeometries(parts, false);
}

/** The soft pads round a high-airflow fan's screw holes, on both faces. */
export function pads(d: number, depth: number, small: number): threeTypes.BufferGeometry {
  const r0 = d * 0.024,
    r1 = d * 0.052,
    g = d * 0.003,
    at = d * FAN_SCREW;
  const ring: [number, number][] = [
    [r1, -g],
    [r1, g],
    [r0, g],
    [r0, -g],
    [r1, -g],
  ];
  const parts = CORNERS.flatMap(([x, y]) =>
    [1, -1].map((side) => lathe(ring, small).translate(x * at, y * at, (side * depth) / 2)),
  );
  return mergeGeometries(parts, false);
}
