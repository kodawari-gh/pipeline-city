// What is on the tray (casetray3d.ts): the stamped panel under the board, its mounts, beads, tie-downs, cable holes, straps and cover.
import { Group } from 'three';
import type * as threeTypes from 'three';
import { softBox } from '@/core/render/three/geometry';
import { CASE_BD, PSU } from '../../layout/layout';
import type * as casedetail3dTypes from '../casedetail3d';
import { TRAY_Z } from '../wires3d';
import { boardPanel } from './boardPanel';
import { cableCover } from './cover';
import { cableHoles } from './holes';
import { tieDowns, velcroStraps } from './ties';

/**
 * The tray: the stamped panel under the board (over the CPU's cut-out), stiffening beads, tie-down bridges in two columns, the cable holes of the
 * kind's gutter (the Mini's rolled holes, the Micro's long slot, the Mid's slanted cut-outs, the Full tower's ringed slots), the leads' own rubber holes
 * where a board of the case's size takes them, the straps of the better cases, and the Full tower's vented cable cover.
 */
export function trayDetail(f: casedetail3dTypes.Frame, inner: threeTypes.Material): Group {
  const g = new Group(),
    k = f.kind,
    east = CASE_BD.x + CASE_BD.w;
  boardPanel(g, k, inner);

  // stiffening beads pressed into the gutter and over the board's top
  const beadTop = f.yTop + 220,
    beadBot = PSU.y - 180;
  for (const x of [east + 1730, east + 1900]) {
    g.add(softBox({ x, y: beadTop, w: 70, h: beadBot - beadTop }, TRAY_Z - 1, TRAY_Z + 9, inner, 4));
  }

  const straps = tieDowns(g, k);
  cableHoles(g, k);
  if (k === 'gamer' || k === 'show') {
    velcroStraps(g, straps, f.acc);
  }
  if (k === 'show') {
    cableCover(g, f);
  }
  return g;
}
