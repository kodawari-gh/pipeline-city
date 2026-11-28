// The Mini's side panel (case3d.ts): a pressed panel over the board's side, a vent patch over the CPU, a screw in each corner, the seam to the
// PSU bay, a label, the top strip's vents.
import { softBox, rectBox } from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { caseWindow } from '@/features/room/render/shell/casedecor';
import { CASE_GLASS, CASE_IN, CASE_PANEL } from '../../layout/layout';
import { badgeTex, decal, FRONT, grow, perfMat, perforated, screws } from '../casekit3d';
import type * as ctxTypes from './ctx';
import type * as lowerTypes from './lower';

/** The maker's badge, silver on the Mini's dark label. */
export const oemBadge = (): ReturnType<typeof badgeTex> =>
  badgeTex('oem', 512, 220, 'hako', '#959aa3', null, '#1d1e22');

/** The pressed panel, the vent patch and the corner screws. */
function pressedPanel({ side }: ctxTypes.CaseCtx): void {
  const r = { x: CASE_IN.x, y: CASE_GLASS.y, w: CASE_IN.w, h: CASE_GLASS.h },
    pressed = { x: r.x + 60, y: r.y + 50, w: r.w - 120, h: r.h - 100 };
  side.add(softBox(pressed, FRONT - 10, FRONT + 14, mat(0x2a_2d_32, { roughness: 0.55 }), 12));
  const v = { x: caseWindow('oem').x + 700, y: r.y + r.h / 2 - 760, w: 1500, h: 1500 };
  side.add(softBox(grow(v, 30), FRONT + 8, FRONT + 18, mat(0x1d_1e_22, { roughness: 0.6 }), 10));
  perforated(side, v, { z: FRONT + 20, kind: 'round', pitch: 52, tone: 0x2a_2d_32, metal: 0.05, rough: 0.6 });
  const corners = [
    [r.x + 120, r.y + 110],
    [r.x + r.w - 120, r.y + 110],
    [r.x + 120, r.y + r.h - 110],
    [r.x + r.w - 120, r.y + r.h - 110],
  ] as const;
  const spots = corners.map(([x, y]) => ({ x, y: -y, z: FRONT + 14 }));
  side.add(screws(spots, 'z+', 62, mat(0x4e_53_60, { metalness: 0.6, roughness: 0.35 })));
}

/** The seam to the PSU bay, the intake under it and the maker's label. */
function psuBay({ side }: ctxTypes.CaseCtx, { intake, right, cy }: lowerTypes.LowerPanel): void {
  const lowY = CASE_GLASS.y + CASE_GLASS.h;
  const seam = { x: CASE_IN.x + 40, y: lowY + 40, w: CASE_IN.w - 80, h: 14 };
  side.add(rectBox(seam, FRONT - 2, FRONT + 1, mat(0x13_15_18, { roughness: 0.7 })));
  const punched = perfMat('round', intake.w, intake.h, 64, 0x2a_2d_32, { metal: 0.05, rough: 0.6 });
  side.add(decal(intake, FRONT + 2, punched));
  const label = { x: right - 700, y: cy - 150, w: 700, h: 300 };
  side.add(softBox(label, FRONT - 4, FRONT + 8, mat(0x1d_1e_22, { roughness: 0.5 }), 8));
  const print = mat(0xff_ff_ff, { map: oemBadge(), roughness: 0.5 });
  side.add(decal(grow(label, -20), FRONT + 9, print));
}

export function oemSide(c: ctxTypes.CaseCtx, lower: lowerTypes.LowerPanel): void {
  pressedPanel(c);
  psuBay(c, lower);
  // the top strip's vents
  for (let k = 0; k < lower.nv; k++) {
    const slot = { x: -2250 + k * 78, y: CASE_PANEL.y + 120, w: 30, h: 190 };
    c.side.add(softBox(slot, FRONT - 4, FRONT + 2, mat(0x13_15_18, { roughness: 0.8 }), 12));
  }
}
