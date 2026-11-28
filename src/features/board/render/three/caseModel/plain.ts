// The Micro's and the Full tower's dress (case3d.ts): one smoked window in a dark gasket, a debossed mark, the intake.
import { softBox } from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { WINDOW_CUTS, caseWindow } from '@/features/room/render/shell/casedecor';
import { CASE, CASE_PANEL, FOOT } from '../../layout/layout';
import { debossMat, decal, FRONT, NONE, perfMat, ring } from '../casekit3d';
import { CASE_Z } from '@/features/room/render/three/roomplan';
import type * as ctxTypes from './ctx';
import type * as lowerTypes from './lower';
import { windowRadius } from './panel';
import { rubberRails } from './rails';

/** One sheet: a smoked window over the upper part in a dark gasket, a debossed mark, the intake, the vents; rubber rails for feet. */
export function matteDress(c: ctxTypes.CaseCtx, { intake, debossAt, nv }: lowerTypes.LowerPanel): void {
  const { side } = c,
    gasket = mat(0x05_06_08, { roughness: 0.6 });
  side.add(ring(caseWindow('matte'), windowRadius('matte'), NONE, 16, FRONT - 2, FRONT + 3, gasket));
  side.add(decal(debossAt, FRONT + 1, debossMat('side', 'hako', 1024, 256)));
  const punched = perfMat('round', intake.w, intake.h, 64, 0x1b_1c_21, { metal: 0.1, rough: 0.85 });
  side.add(decal(intake, FRONT + 2, punched));
  for (let k = 0; k < nv; k++) {
    const slot = { x: -2250 + k * 78, y: CASE_PANEL.y + 120, w: 30, h: 190 };
    side.add(softBox(slot, FRONT - 4, FRONT + 1, c.dark, 12));
  }
  rubberRails(c);
}

/** A smoked glass in a thin dark gasket, a debossed four-bar mark, a hex mesh intake, a flat graphite plinth under the case. */
export function showDress({ root, side, bottom }: ctxTypes.CaseCtx, { intake, debossAt }: lowerTypes.LowerPanel): void {
  const gasket = mat(0x13_15_18, { metalness: 0.5, roughness: 0.3 });
  const win = caseWindow('show');
  side.add(ring(win, windowRadius('show'), WINDOW_CUTS.show, 30, FRONT - 2, FRONT + 14, gasket));
  side.add(decal(debossAt, FRONT + 1, debossMat('side', 'hako', 1024, 256)));
  const mesh = perfMat('hex', intake.w, intake.h, 46, 0x2a_2d_32, { metal: 0.5, rough: 0.4 });
  side.add(decal(intake, FRONT + 4, mesh));
  const plinth = { x: CASE.x + 250, y: bottom - 10, w: CASE.w - 500, h: FOOT + 10 };
  const graphite = mat(0x4e_53_60, { metalness: 0.5, roughness: 0.5 });
  root.add(softBox(plinth, CASE_Z + 250, FRONT - 250, graphite, 30));
}
