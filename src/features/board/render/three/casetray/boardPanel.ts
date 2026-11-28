// The stamped panel under the board (casetray3d.ts), over the CPU's cut-out, with the standoff positions.
import type { Group } from 'three';
import type * as threeTypes from 'three';
import type * as geometryTypes from '@/core/render/three/geometry';
import { CASE_BD, GEO } from '../../layout/layout';
import { NONE, outlinePts, ring, shapeOf, slab } from '../casekit3d';
import type * as casedetail3dTypes from '../casedetail3d';
import { TRAY_Z } from '../wires3d';
import { CPU_CUT, PANEL } from './common';
import { mounts } from './mounts';

/** Adds to `g` the panel, the cut-out's ring and the mounts. */
export function boardPanel(g: Group, kind: casedetail3dTypes.Frame['kind'], inner: threeTypes.Material): void {
  const bd = CASE_BD,
    z = TRAY_Z + PANEL;
  const panel: geometryTypes.RectLike = { x: bd.x + 80, y: bd.y - 90, w: bd.w + 40, h: bd.h + 170 },
    cut = kind === 'oem' ? [] : [outlinePts(CPU_CUT, 140)];
  const pts = outlinePts(panel, 70);
  g.add(slab(shapeOf(pts, cut), TRAY_Z - 1, z, inner, 5));
  if (kind !== 'oem') {
    g.add(ring(CPU_CUT, 140, NONE, 26, TRAY_Z - 1, z + 6, inner));
  }
  g.add(mounts(GEO.holes, kind));
}
