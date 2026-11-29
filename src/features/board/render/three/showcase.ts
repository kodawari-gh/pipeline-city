// Parts for the shop's showcase viewer (core/render/three/viewer.ts): a part built alone, stood upright, centred on the origin and resting on y = 0.
// The builders are the case's own (machine3d.ts): the gallery shows the very models the game and Build my PC show, in the PC's own palette. A part
// that wears 2D art bakes it with its own `ArtSet`, which the viewer runs and drops with the part; the CPU's lid fades over the die as in the case.
// A kind with no 3D model yet gives null. The parts' own showcases: `showcase/`.
import type { Object3D } from 'three';
import { builtinTheme } from '@/core/render/theme';
import type * as themeTypes from '@/core/render/theme';
import { getSpec } from '@/features/board/sim/specs';
import { routerTier } from './router3d';
import { boardShowcase, routerShowcase } from './showcase/board';
import { caseShowcase } from './showcase/case';
import { cardShowcase, cpuShowcase, ramShowcase, tpmShowcase } from './showcase/chips';
import { coolerShowcase, fanShowcase, radiatorShowcase, sinkShowcase } from './showcase/cooling';
import { driveShowcase } from './showcase/drives';
import { displayShowcase, psuShowcase } from './showcase/shelf';

const CASE_ID = /^case(?<tier>\d)$/u,
  BOARD_ID = /^board(?<tier>\d)$/u;

/** The model of a device by its kind. */
function partShowcase(spec: NonNullable<ReturnType<typeof getSpec>>, T: themeTypes.Theme): Object3D | null {
  switch (spec.kind) {
    case 'ram': {
      return ramShowcase(spec, T);
    }
    case 'gpu':
    case 'npu':
    case 'nic': {
      return cardShowcase(spec, T);
    }
    case 'cpu': {
      return cpuShowcase(spec, T);
    }
    case 'cooler': {
      return coolerShowcase(spec.visual);
    }
    case 'fan': {
      return fanShowcase(spec);
    }
    case 'storage': {
      return driveShowcase(spec, T);
    }
    case 'psu': {
      return psuShowcase(spec);
    }
    case 'radiator': {
      return radiatorShowcase(spec.visual);
    }
    case 'tpm': {
      return tpmShowcase(spec.visual, T);
    }
    case 'vrm-sink':
    case 'ram-sink': {
      return sinkShowcase(spec.kind, spec.visual, T);
    }
    case 'display': {
      return displayShowcase();
    }
    default: {
      return null;
    }
  }
}

/** The showcase model of a shop item, or null where there is none (a kind without a 3D builder). `T`: the PC's own palette, as the case uses. */
export function buildShowcaseModel(specId: string, T: themeTypes.Theme = builtinTheme()): Object3D | null {
  const c = CASE_ID.exec(specId);
  if (c) {
    return caseShowcase(Number(c[1]), T);
  }
  const b = BOARD_ID.exec(specId);
  if (b) {
    return boardShowcase(Number(b[1]), T);
  }
  // (the router of a tier: the model the studio's wall and the room's shelf show, its first LAN and its WAN lit)
  const rt = routerTier(specId);
  // (a still has no link: its jacks' lights stay out, and no lamp is built for them)
  if (rt !== null) {
    return rt >= 1 && rt <= 4 ? routerShowcase(rt, T) : null;
  }
  const spec = getSpec(specId);
  return spec ? partShowcase(spec, T) : null;
}
