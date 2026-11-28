// The Mini's plastic front (case3d.ts): a grille over each front fan, two drive-bay blanks, the maker's badge, the bays behind them, round feet.
import { SEG, post, rectBox } from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { CASE_D, CASE_Z, FAN_MAX } from '@/features/room/render/three/roomplan';
import { frontFanRects } from '@/features/room/render/desk/props/case';
import { CASE, FOOT } from '../../layout/layout';
import { decalX, FRONT, wallX } from '../casekit3d';
import type * as casekit3dTypes from '../casekit3d';
import { bayFrame } from '../casedetail3d';
import type * as ctxTypes from './ctx';
import { OEM_BEZEL } from './looks';
import { oemBadge } from './oemSide';

/** The plastic front, with a round grille of slots cut through it over each front fan. */
function bezel({ root, ex }: ctxTypes.CaseCtx, zc: number): void {
  const C = CASE,
    m = mat(0x1d_1e_22, { roughness: 0.65 });
  const fans = frontFanRects(),
    grilleR = Math.min(fans[0]?.h ?? FAN_MAX, FAN_MAX) * 0.45,
    slots: casekit3dTypes.Span[] = [];
  for (const fan of fans) {
    for (let k = -6; k <= 6; k++) {
      const yc = fan.y + fan.h / 2 + k * 130,
        half = Math.sqrt(grilleR * grilleR - (k * 130) ** 2);
      slots.push({ y0: yc - 30, y1: yc + 30, z0: zc - half, z1: zc + half, r: 26 });
    }
  }
  const face = { y0: C.y - 8, y1: C.y + C.h + 8, z0: CASE_Z + 10, z1: FRONT + 12, r: 40 };
  root.add(wallX(ex - OEM_BEZEL, ex + 50, face, slots, m));
}

/** Two 5.25-inch bay blanks, each in its dark gap: a face with soft corners, a raised rim round a recessed panel, the release notch under it. */
function bayBlanks({ root, ex }: ctxTypes.CaseCtx, zc: number): void {
  const blank = mat(0x2a_2d_32, { roughness: 0.6 }),
    gap = mat(0x05_06_08, { roughness: 0.9 });
  for (let k = 0; k < 2; k++) {
    const b: casekit3dTypes.Span = {
        y0: CASE.y + 520 + k * 470,
        y1: CASE.y + 940 + k * 470,
        z0: zc - 740,
        z1: zc + 740,
        r: 12,
      },
      inset = (e: number): casekit3dTypes.Span => ({ y0: b.y0 + e, y1: b.y1 - e, z0: b.z0 + e, z1: b.z1 - e, r: 10 });
    root.add(
      wallX(ex + 48, ex + 52, inset(-14), [], gap),
      wallX(ex + 52, ex + 66, b, [], blank, 3),
      wallX(ex + 66, ex + 71, inset(34), [inset(64)], blank),
    );
    root.add(rectBox({ x: ex + 62, y: b.y1 - 26, w: 10, h: 16 }, zc - 110, zc + 110, gap));
  }
}

/** The maker's badge over the bays. */
function frontBadge({ root, ex }: ctxTypes.CaseCtx, zc: number): void {
  const badge: casekit3dTypes.Span = { y0: CASE.y + 220, y1: CASE.y + 390, z0: zc - 300, z1: zc + 300, r: 24 };
  root.add(wallX(ex + 50, ex + 58, badge, [], mat(0x2a_2d_32, { roughness: 0.5 }), 2));
  const print = { ...badge, y0: badge.y0 + 16, y1: badge.y1 - 16, z0: badge.z0 + 30, z1: badge.z1 - 30 };
  const silver = mat(0xff_ff_ff, { map: oemBadge(), roughness: 0.5 });
  root.add(decalX(ex + 59, print, 1, silver));
}

export function oemFront(c: ctxTypes.CaseCtx): void {
  const { root, ex, bottom } = c,
    zc = CASE_Z + CASE_D / 2;
  bezel(c, zc);
  bayBlanks(c, zc);
  root.add(bayFrame());
  frontBadge(c, zc);
  const foot = mat(0x2a_2d_32, { roughness: 0.9 });
  for (const x of [CASE.x + 400, ex - 400]) {
    for (const z of [CASE_Z + 420, FRONT - 420]) {
      root.add(post({ x, y: bottom + FOOT, z, r: 110, h: FOOT, sides: SEG.disc, rTop: 95 }, foot));
    }
  }
}
