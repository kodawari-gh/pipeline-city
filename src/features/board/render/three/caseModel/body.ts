// The body of a case (case3d.ts): the top and the floor, the walls and what is in them, the tray, the controls.
import { CASE_D, CASE_Z } from '@/features/room/render/three/roomplan';
import { PCIE_RAILS, TOP_FANS } from '../../layout/layout';
import { clipY, shapeOf, slab, slabWithOpening } from '../casekit3d';
import { controls, fanMountPlates, frontWall, hinges, psuFilter, psuIntake, rearWall } from '../casedetail3d';
import type * as casedetail3dTypes from '../casedetail3d';
import { frameDetail, traySheet, trayDetail } from '../casetray3d';
import type * as ctxTypes from './ctx';
import { GAMER_CAP } from './looks';

/** An opening in a horizontal sheet (layout x and depth). */
export interface Vent {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

/** The opening in the top over the top fans, or null: the case has none there. */
export function topVent(): Vent | null {
  const [first] = TOP_FANS,
    last = TOP_FANS.at(-1);
  if (!first || !last) {
    return null;
  }
  const zc = CASE_Z + CASE_D / 2,
    w = CASE_D - 1600;
  return { x0: first.x - 60, x1: last.x + first.w + 60, z0: zc - w / 2, z1: zc + w / 2 };
}

/** The top and the floor: the outline above and below the cavity, cut open over the top fans and under the power supply. */
function topAndFloor({ root, f, outer, body }: ctxTypes.CaseCtx, vent: Vent | null): void {
  const topPts = clipY(outer(), -f.yTop, 1);
  if (vent) {
    root.add(...slabWithOpening(topPts, { z0: f.z0, z1: f.z1, hole: vent, m: body }));
  } else {
    root.add(slab(shapeOf(topPts), f.z0, f.z1, body, 18));
  }
  const floorPts = clipY(outer(), -f.yBot, -1);
  root.add(...slabWithOpening(floorPts, { z0: f.z0, z1: f.z1, hole: psuIntake(), m: body }));
}

/** The body: the top and the floor, the rear and front walls with their openings, the back sheet, the controls and the door's hinges. */
export function buildBody(c: ctxTypes.CaseCtx, vent: Vent | null): casedetail3dTypes.Controls {
  const { root, f, ex, spins } = c;
  topAndFloor(c, vent);
  root.add(
    rearWall(f, PCIE_RAILS.length),
    frontWall(f, spins, ex),
    psuFilter(f, c.bottom),
    traySheet(f, c.outer(), c.inner),
    trayDetail(f, c.inner),
    fanMountPlates(c.inner),
  );
  // where the door's hooks go into the frame's rim
  root.add(frameDetail(f, ex, c.hooks));
  const ctl = controls(f, ex, GAMER_CAP);
  root.add(ctl.root);
  spins.push(...ctl.spins);
  if (c.kind === 'gamer' || c.kind === 'show') {
    root.add(hinges(ex, f.yTop, f.yBot));
  }
  return ctl;
}
