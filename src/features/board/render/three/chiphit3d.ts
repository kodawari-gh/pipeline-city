// What the pointer meets on the live faces (chips3d.ts).
import type * as threeTypes from 'three';
import type { Face } from './chipface3d';
import { partsOf, smallestAt } from './chipparts3d';
import type * as partsTypes from './chipparts3d';
import { frameOf, rayOnPlane, viewOn } from './chipview3d';
import type * as viewTypes from './chipview3d';

/**
 * The id of the part of a die the ray through the screen point (`x`, `y`: -1 to 1) meets, when the face shows and the zoom is past the part's
 * hover zoom (the 2D hits, `board.ts`): `cpu.<block>` on the CPU, `<slot>.<part>` on a card. The smallest rectangle wins. Null: none.
 */
export function hitFaces(
  { cam, H }: viewTypes.Eye,
  { faces, src }: { faces: readonly Face[]; src: partsTypes.PartSources },
  { x, y }: Pick<threeTypes.Vector2, 'x' | 'y'>,
): string | null {
  for (const f of faces) {
    if (!f.mesh.visible || f.mat.opacity < 0.5) {
      continue;
    }
    const plane = { z: f.z, inv: frameOf(f.parent) },
      hit = rayOnPlane(cam, { nx: x, ny: y }, plane);
    if (!hit) {
      continue;
    }
    const { zoom } = viewOn(cam, H, plane),
      best = smallestAt(partsOf(src, f), { x: hit.x, y: hit.y, zoom });
    if (best !== null) {
      return best;
    }
  }
  return null;
}
