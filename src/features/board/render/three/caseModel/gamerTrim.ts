// The Mid's trim under and round its window (case3d.ts): the bezel and the violet strip.
import { rectBox } from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { WINDOW_CUTS, caseWindow } from '@/features/room/render/shell/casedecor';
import { FRONT, ring } from '../casekit3d';
import { glowMat, light } from '../fans3d';
import type * as ctxTypes from './ctx';
import { windowRadius } from './panel';

/** The bezel round the window, and the strip under the glass. */
export function windowTrim({ side, spins, acc, f }: ctxTypes.CaseCtx): void {
  const win = caseWindow('gamer'),
    wr = windowRadius('gamer'),
    cuts = WINDOW_CUTS.gamer;
  const bezel = mat(0x1d_1e_22, { metalness: 0.5, roughness: 0.35 });
  side.add(ring(win, wr, cuts, 34, FRONT - 2, FRONT + 16, bezel));
  const bead = mat(0x4e_53_60, { metalness: 0.7, roughness: 0.3 });
  side.add(ring(win, wr, cuts, 6, FRONT + 16, FRONT + 20, bead));
  const strip = glowMat(acc, 0x15_12_1f);
  const under = { x: win.x + 140, y: win.y + win.h - 70, w: win.w - 280, h: 26 };
  side.add(rectBox(under, f.z1 - 30, f.z1 - 4, strip));
  spins.push(light(strip, acc, 1.6));
}
