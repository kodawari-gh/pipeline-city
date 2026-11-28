// How much of a live face the camera sees each frame (chips3d.ts), read in the face's own frame: a card may still be turning.
import { DEVICE_LOD, deviceLod, dieShow, seenZoom, smooth } from '@/core/render/lod/lod';
import type * as lodTypes from '@/core/render/lod/lod';
import { shown } from '@/core/render/three/artlod';
import type * as artlodTypes from '@/core/render/three/artlod';
import type { Face } from './chipface3d';
import { frameOf, viewOn } from './chipview3d';
import type * as viewTypes from './chipview3d';

/** The view when the camera looks past the plane: everything is in it. */
export const EVERYWHERE: lodTypes.LodRect = { x: -1e7, y: -1e7, w: 2e7, h: 2e7 };

export interface DieSight {
  zoom: number;
  seen: number;
  view: lodTypes.LodRect;
  /** How much of the die shows: the lid's fade over the die view's band. */
  alpha: number;
}

/** The die of plan `plan` on the face `f`. */
export function dieSight({ cam, H }: viewTypes.Eye, f: Face, plan: artlodTypes.Rect): DieSight {
  const v = viewOn(cam, H, { z: f.z, inv: frameOf(f.parent) }),
    view = v.rect ?? EVERYWHERE,
    p = deviceLod(plan, view),
    seen = seenZoom(v.zoom, p.focus);
  return { zoom: v.zoom, seen, view, alpha: p.onScreen ? dieShow(seen, plan.w) : 0 };
}

/** A die view's sight (a network card's, the router's), which draws only while its die shows. */
export function viewSight(
  eye: viewTypes.Eye,
  f: Face,
): { alpha: number; zoom: number; view: lodTypes.LodRect; shown: boolean } {
  const { zoom, view, alpha } = dieSight(eye, f, f.rect);
  return { alpha, zoom, view, shown: alpha > 0.01 && shown(f.parent) };
}

/** A card's lit copper: it shows once the card lies flat, component side up (the card's parts band). */
export function traceSight({ cam, H }: viewTypes.Eye, f: Face): { zoom: number; alpha: number } {
  const { zoom } = viewOn(cam, H, { z: f.z, inv: frameOf(f.parent) }),
    [lo, hi] = f.band ?? DEVICE_LOD.nic.parts;
  return { zoom, alpha: shown(f.parent) ? smooth(lo, hi, zoom) : 0 };
}
