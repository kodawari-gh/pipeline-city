// The lights of a case that live (case3d.ts): the accent strip on its front rim and the strips inside it.
import type * as threeTypes from 'three';
import { rectBox } from '@/core/render/three/geometry';
import { seeThrough } from '@/core/render/three/pick';
import { builtinTheme } from '@/core/render/theme';
import type * as casedecorTypes from '@/features/room/render/shell/casedecor';
import type * as exteriorTypes from '@/features/room/render/shell/exterior';
import { CASE_GLASS } from '../../layout/layout';
import { FRONT } from '../casekit3d';
import { glowMat, light } from '../fans3d';
import type * as fans3dTypes from '../fans3d';
import type * as typesTypes from './types';

const STRIP_T = builtinTheme();

/** The strip's colour in each state. */
const STRIP_COLOR: Record<exteriorTypes.StripMode, 'bad' | 'ld' | 'alu'> = {
  off: 'alu',
  idle: 'alu',
  halt: 'ld',
  work: 'alu',
  error: 'bad',
  dead: 'bad',
};

/** The strip's intensity in each state, at wall time `wall`. */
const STRIP_GLOW: Record<exteriorTypes.StripMode, (wall: number) => number> = {
  off: () => 0,
  idle: () => 0.7,
  halt: () => 1.2,
  work: (wall) => 1 + Math.sin(wall / 420) * 0.6,
  error: (wall) => (Math.floor(wall / 420) % 2 ? 1.8 : 0.3),
  dead: () => 0.6,
};

/**
 * The accent strip's light by the machine's state (`drawStrip` in 2D): off dark, idle a dim cyan, halted a steady amber, working a slow
 * breath, an error blinks red, a dead board a dim red. `wall`: wall time in ms (an alarm must not stop on a pause).
 */
export function stripLight(m: threeTypes.MeshStandardMaterial, mode: exteriorTypes.StripMode, wall: number): void {
  m.emissive.set(STRIP_T[STRIP_COLOR[mode]]);
  m.emissiveIntensity = STRIP_GLOW[mode](wall);
}

/** The light strips along the inside of the top and the front: RGB in the gaming case (the accent), the violet in the showcase, none in the plain cases. */
export function innerStrips(
  kind: casedecorTypes.CaseKind,
  cm: Pick<typesTypes.CaseModel, 'rgb' | 'accent'>,
): { roots: threeTypes.Mesh[]; spins: fans3dTypes.Spin[] } {
  const roots: threeTypes.Mesh[] = [],
    spins: fans3dTypes.Spin[] = [],
    gl = CASE_GLASS;
  if (cm.rgb) {
    for (const r of [
      { x: gl.x + 200, y: gl.y + 40, w: gl.w - 400, h: 50 },
      { x: gl.x + gl.w - 90, y: gl.y + 300, w: 50, h: gl.h - 600 },
    ]) {
      const m = glowMat(cm.accent);
      roots.push(seeThrough(rectBox(r, FRONT - 400, FRONT - 340, m)));
      spins.push(kind === 'show' ? light(m, cm.accent, 2) : light(m));
    }
  }
  return { roots, spins };
}
