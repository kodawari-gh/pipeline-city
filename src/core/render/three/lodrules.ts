// The rules of a model's distance LOD (partlod.ts): the size classes, the zoom under which each class is far, and what holds a part in full
// detail.
import type * as threeTypes from 'three';

/** The size classes: the greatest world radius of each (a screw, a plug, a chip, a small bracket). A greater mesh has no stand-in. */
export const LOD_RADII = [25, 50, 100, 200, Infinity] as const;
/**
 * The last class holds every greater mesh (a fan frame, a card, a panel): it draws as stand-ins under this zoom (screen pixels per world unit),
 * which is the room overview (LPC5). There the machine covers a small part of the screen and nobody works on a part.
 */
export const LOD_OVERVIEW = 0.05;
/** The overview's class. */
export const BIG = LOD_RADII.length - 1;
/** A class draws as stand-ins while its greatest radius is under this many pixels on the screen. */
export const LOD_PX = 8;
/** The zoom under which the class of greatest radius `r` is far. */
const farAt = (r: number): number => (r === Infinity ? LOD_OVERVIEW : LOD_PX / r);
/** The dead band: a class goes back to its parts only over `LOD_PX * (1 + LOD_BAND)`, so a zoom that wobbles at the limit switches nothing. */
export const LOD_BAND = 0.25;

/** The size class of a mesh of this world radius (an index of `LOD_RADII`), or -1: too large for a stand-in. */
export const sizeClass = (radius: number): number => LOD_RADII.findIndex((r) => radius <= r);

/**
 * Which classes draw as stand-ins at `zoom` (screen pixels per world unit at the model), given which did (`was`): on under the class's
 * limit, off over the limit plus the dead band, as it was between the two. `ceil`: a zoom from which no class is ever far (a view the
 * player works in, Build my PC's own); the limits and their dead bands stay under it.
 */
export function farClasses(zoom: number, was: readonly boolean[] = [], ceil = Infinity): boolean[] {
  return LOD_RADII.map((r, i) => {
    const at = Math.min(farAt(r), ceil / (1 + LOD_BAND));
    if (zoom < at) {
      return true;
    }
    return zoom >= ceil || zoom > at * (1 + LOD_BAND) ? false : Boolean(was[i]);
  });
}

/** Is `o` held in full detail: it, or an object above it, is one of `holds` (a part the player points at, selects or drags, a part a step moves). */
export function heldBy(o: threeTypes.Object3D, holds: ReadonlySet<threeTypes.Object3D>): boolean {
  if (holds.size > 0) {
    for (let p: threeTypes.Object3D | null = o; p; p = p.parent) {
      if (holds.has(p)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * The hold rule: a stand-in draws only while its class is far and none of the meshes it draws for is held (`heldBy`). One held mesh sends
 * the whole stand-in back to its parts, so a held part is never half merged.
 */
export const standInDraws = (
  far: boolean,
  sources: readonly threeTypes.Object3D[],
  holds: ReadonlySet<threeTypes.Object3D>,
): boolean => far && !sources.some((s) => heldBy(s, holds));

export interface LodScope {
  /**
   * Subtrees that are shown, hidden, faded or moved as a whole after the build (a lid, a cooler, a group shown by zoom, a group built again
   * alone). The stand-ins of what is inside one are its children: they follow it, and a fade reaches their materials (`fadeTree`).
   */
  anchors?: readonly threeTypes.Object3D[];
  /** Subtrees left out: their meshes move one by one, or are built again alone. An anchor inside one is in again. */
  skip?: readonly threeTypes.Object3D[];
}

/** A mesh that goes in a stand-in: its anchor (the nearest above it, else the root) and its size class. */
export interface Source {
  mesh: threeTypes.Mesh;
  anchor: threeTypes.Object3D;
  cls: number;
}
