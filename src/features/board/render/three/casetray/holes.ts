// The cable holes of the tray (casetray3d.ts): the kind's own column in the gutter, and the leads' holes.
import type { Group } from 'three';
import { geoOf } from '../../layout/boardlayout';
import { CASE_BD, FAN_SLOT, LAYOUT_CASE } from '../../layout/layout';
import { GROMMETS } from '../casedetail3d';
import type * as casedetail3dTypes from '../casedetail3d';
import { baseCagePlan, cageGrommet, cagePlan } from '../drivecage3d';
import { grommet } from '../wires3d';
import { leadHole } from './leadLooks';

type Kind = casedetail3dTypes.Frame['kind'];

/** The kind's own column in the gutter: the Mini's rolled holes, the Micro's long slot, the Mid's slanted cut-outs, the Full tower's ringed slots. */
function gutterHoles(g: Group, kind: Kind): void {
  const bd = CASE_BD,
    x = bd.x + bd.w + 820,
    style = GROMMETS[kind];
  if (kind === 'oem') {
    for (const y of [bd.y + 700, bd.y + 2000]) {
      g.add(grommet({ x, y, w: 180, h: 560 }, style));
    }
  }
  if (kind === 'matte') {
    g.add(grommet({ x, y: bd.y + 500, w: 220, h: bd.h * 0.5 }, style));
  }
  if (kind === 'gamer') {
    for (let i = 0; i < 3; i++) {
      g.add(grommet({ x, y: bd.y + 400 + i * (bd.h * 0.27), w: 220, h: bd.h * 0.2 }, style, 120));
    }
  }
  if (kind === 'show') {
    for (let i = 0; i < 3; i++) {
      g.add(grommet({ x, y: bd.y + 400 + i * (bd.h * 0.3), w: 240, h: bd.h * 0.22 }, style));
    }
  }
}

/** The cable holes, added to `g`: the kind's column, and the leads' holes (a board of the case's size brings its leads out of these, `buildCables`). */
export function cableHoles(g: Group, kind: Kind): void {
  const bd = CASE_BD,
    east = bd.x + bd.w,
    geo = geoOf(LAYOUT_CASE),
    style = GROMMETS[kind];
  gutterHoles(g, kind);
  const { atx, cpw } = geo;
  g.add(
    grommet({ x: east + 620, y: atx.y + atx.h / 2 - 340, w: 60, h: 680 }, style),
    grommet({ x: cpw.x - 60, y: bd.y - 270, w: cpw.w + 120, h: 60 }, style),
    grommet(FAN_SLOT, style),
  );
  // the drives' cables go back through a slot behind each drive cage (drivecage3d.ts)
  const upper = cageGrommet(cagePlan()),
    base = cageGrommet(baseCagePlan());
  g.add(grommet(upper, style), grommet(base, style));
  const [s0] = geo.sata,
    sn = geo.sata.at(-1);
  if (s0 && sn) {
    g.add(grommet({ x: east + 390, y: s0.y - 60, w: 60, h: sn.y + sn.h - s0.y + 120 }, style));
  }
  g.add(grommet(leadHole(), style));
}
