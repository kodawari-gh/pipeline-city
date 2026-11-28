// A case, step by step (case3d.ts): the body, the side panel, the front rim, the kind's dress, the filter, the screws and the door.
import type * as threeTypes from 'three';
import type * as casedetail3dTypes from '../casedetail3d';
import { buildBody, topVent } from './body';
import type * as ctxTypes from './ctx';
import { DRESS } from './dress';
import { hangDoor, panelScrews, topFilter } from './finish';
import { lowerPanel } from './lower';
import { sidePanel } from './panel';
import { frontRim } from './rim';

export interface Assembled {
  ctl: casedetail3dTypes.Controls;
  glass: threeTypes.Mesh | null;
  strip: threeTypes.MeshStandardMaterial;
  screws: threeTypes.Object3D[];
  door: threeTypes.Group;
  hit: threeTypes.Mesh;
  px: number;
}

/** Builds every part into the context's groups, in this order. */
export function assemble(c: ctxTypes.CaseCtx): Assembled {
  const vent = topVent();
  const ctl = buildBody(c, vent);
  const lower = lowerPanel(),
    glass = sidePanel(c, lower),
    strip = frontRim(c);
  DRESS[c.kind](c, lower);
  if (vent) {
    topFilter(c, vent);
  }
  const screws = panelScrews(c);
  return { ctl, glass, strip, screws, ...hangDoor(c) };
}
