// The Mid's dress (case3d.ts): the mesh cap on the cut corner, slanted vents along the top strip, a bezel round the cut-corner window, one violet
// strip under the glass, a debossed logo plate, two rubber rails.
import { softBox } from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { debossMat, decal, FRONT, grow, perfMat } from '../casekit3d';
import type * as ctxTypes from './ctx';
import { gamerCap, slantedVents } from './gamerCap';
import { windowTrim } from './gamerTrim';
import type * as lowerTypes from './lower';
import { rubberRails } from './rails';

export function gamerDress(c: ctxTypes.CaseCtx, { intake, right, cy, nv }: lowerTypes.LowerPanel): void {
  const { side } = c;
  gamerCap(c);
  slantedVents(c, nv);
  windowTrim(c);
  const punched = perfMat('round', intake.w, intake.h, 64, 0x23_29_38, { metal: 0.5, rough: 0.4 });
  side.add(decal(intake, FRONT + 2, punched));
  const plate = { x: right - 1100, y: cy - 190, w: 1100, h: 380 };
  side.add(softBox(plate, FRONT - 2, FRONT + 18, mat(0x13_15_18, { roughness: 0.4, metalness: 0.4 }), 10));
  // the maker's lockup debossed into the plate: a dark print over a paler lip
  const lockup = debossMat('plate', 'hako', 1024, 256);
  side.add(decal(grow(plate, -70), FRONT + 18.5, lockup));
  rubberRails(c);
}
