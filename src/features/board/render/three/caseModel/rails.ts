// Two flat rubber rails for feet (the Micro and the Mid).
import { softBox } from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { CASE_Z } from '@/features/room/render/three/roomplan';
import { CASE, FOOT } from '../../layout/layout';
import { FRONT } from '../casekit3d';
import type * as ctxTypes from './ctx';

export function rubberRails({ root, bottom }: ctxTypes.CaseCtx): void {
  const rubber = mat(0x05_06_08, { roughness: 0.95 });
  for (const x of [CASE.x + 300, CASE.x + CASE.w - 600]) {
    root.add(softBox({ x, y: bottom - 10, w: 300, h: FOOT + 10 }, CASE_Z + 260, FRONT - 260, rubber, 30));
  }
}
