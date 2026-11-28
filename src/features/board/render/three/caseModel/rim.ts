// The front rim of a case (case3d.ts): a slim vent column and the accent strip.
import { BoxGeometry } from 'three';
import type * as threeTypes from 'three';
import { instanced, rectBox } from '@/core/render/three/geometry';
import { seeThrough } from '@/core/render/three/pick';
import { stripRect } from '@/features/room/render/shell/exterior';
import { FRONT } from '../casekit3d';
import { glowMat } from '../fans3d';
import type * as ctxTypes from './ctx';

/** The front rim: a slim vent column and the accent strip (the machine's state, `stripModeOf`). */
export function frontRim(c: ctxTypes.CaseCtx): threeTypes.MeshStandardMaterial {
  const st = stripRect(),
    oem = c.kind === 'oem',
    rim = oem ? FRONT + 12 : FRONT, // (on the Mini's plastic front)
    to = oem ? c.root : c.side;
  const slotsAt = [];
  for (let y = st.y0 + 260; y + 120 < st.y1; y += 215) {
    slotsAt.push({ x: st.x + 70, y: -(y + 60), z: rim + 1, sx: 16, sy: 120, sz: 4 });
  }
  to.add(instanced(new BoxGeometry(1, 1, 1), c.dark, slotsAt));
  const strip = glowMat(c.acc, 0x0b_0c_10);
  to.add(seeThrough(rectBox({ x: st.x, y: st.y0, w: st.w, h: st.y1 - st.y0 }, rim - 4, rim + 6, strip)));
  return strip;
}
