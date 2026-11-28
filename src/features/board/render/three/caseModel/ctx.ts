// The case being built (case3d.ts): its groups, its materials, its cavity and its outline.
import { Group } from 'three';
import type * as threeTypes from 'three';
import { tag } from '@/core/render/three/pick';
import type * as themeTypes from '@/core/render/theme';
import { CASE_Z } from '@/features/room/render/three/roomplan';
import type * as casedecorTypes from '@/features/room/render/shell/casedecor';
import { CASE, CASE_PANEL } from '../../layout/layout';
import { FRONT, hex, outlinePts, SIDE_T } from '../casekit3d';
import type * as fans3dTypes from '../fans3d';
import type * as casedetail3dTypes from '../casedetail3d';
import { caseMats, LOOKS, OUTLINE_CUTS } from './looks';
import type * as looksTypes from './looks';

export interface CaseCtx {
  kind: casedecorTypes.CaseKind;
  L: looksTypes.CaseLook;
  root: Group;
  side: Group;
  spins: fans3dTypes.Spin[];
  /** The case's front edge (layout x) and its floor (layout y). */
  ex: number;
  bottom: number;
  body: threeTypes.MeshStandardMaterial;
  inner: threeTypes.MeshStandardMaterial;
  dark: threeTypes.MeshStandardMaterial;
  acc: number;
  cuts: casedecorTypes.Cuts;
  outer: () => threeTypes.Vector2[];
  /** The cavity the details are built round. */
  f: casedetail3dTypes.Frame;
  /** Where the door's hooks sit along the top rail. */
  hooks: { xs: number[]; y: number };
}

export function caseCtx(kind: casedecorTypes.CaseKind, T: themeTypes.Theme): CaseCtx {
  const L = LOOKS[kind],
    C = CASE,
    bottom = C.y + C.h;
  const root = tag(new Group(), 'case'),
    side = new Group(),
    ex = C.x + C.w;
  const { body, inner, dark } = caseMats(kind, L);
  const acc = kind === 'gamer' || kind === 'show' ? hex(T.mul) : hex(T.alu);
  const cuts = OUTLINE_CUTS[kind];
  const outer = () => outlinePts(C, L.rad, cuts);
  const f: casedetail3dTypes.Frame = {
    kind,
    body,
    acc,
    yTop: C.y + CASE_PANEL.h,
    yBot: bottom - 150,
    z0: CASE_Z + 70,
    z1: FRONT - SIDE_T,
  };
  // the door's hooks along the top rail, clear of the cut corners
  const hooks = { xs: [C.x + C.w * 0.2, C.x + C.w * 0.45, C.x + C.w * 0.68], y: (C.y + f.yTop) / 2 };
  return { kind, L, root, side, spins: [], ex, bottom, body, inner, dark, acc, cuts, outer, f, hooks };
}
