// The ISP's plate of the studio's wall (studiowall3d.ts) and what the wall's builders share.
import { Group } from 'three';
import type * as threeTypes from 'three';
import { SEG } from '@/core/render/three/geometry';
import type * as geometryTypes from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { outlinePts, shapeOf, slab } from '../casekit3d';
import type { PortKind } from '../plugs3d';
import { qsfpLook } from '../qsfp3d';
import { jackLook } from '../rj45jack3d';
import { CAGE, RJ } from '../router3d';
import { cageAt, jackAt } from '../routerjacks3d';
import type { WallPlan } from './plan';

/** A layout rect (y down) over a box of the world (y up). */
export const lay = ({
  x0,
  x1,
  y0,
  y1,
}: {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}): geometryTypes.RectLike => ({
  x: x0,
  y: -y1,
  w: x1 - x0,
  h: y1 - y0,
});

const PLATE = 0xcf_d2_d8;
export const plateMaterial = (): threeTypes.MeshStandardMaterial => mat(PLATE, { roughness: 0.42 });

/** The port's own parts in the plate's opening. */
function addPort(g: threeTypes.Group, plan: WallPlan, kind: PortKind): void {
  const [x, y, z] = plan.isp.jack,
    steelShell = mat(0x95_9a_a3, { metalness: 0.8, roughness: 0.44 });
  if (kind === 'qsfp') {
    cageAt(g, { x, y, face: z }, { look: qsfpLook(steelShell) });
    return;
  }
  // (a wall jack has no lights of its own)
  const look = jackLook(steelShell);
  for (const l of [look.link, look.act]) {
    l.emissiveIntensity = 0;
  }
  jackAt(g, { x, y, face: z }, { look });
}

/** The ISP's plate with the port the plan arrives on (`ispPort`): an RJ45 jack, or a QSFP+ cage for the plan copper cannot carry. The lamps along its foot are the wall's (`buildStill`). */
export function ispPlate(plan: WallPlan, kind: PortKind): Group {
  const t = plan.isp,
    [jx, jy] = t.jack,
    g = new Group();
  const { w, h } = kind === 'qsfp' ? CAGE : RJ;
  const hole = outlinePts(lay({ x0: jx - w / 2, x1: jx + w / 2, y0: jy - h / 2, y1: jy + h / 2 }), 0);
  const outline = outlinePts(lay(t), 240, undefined, SEG.cornerCoarse);
  g.add(slab(shapeOf(outline, [hole]), plan.face.z, t.z, plateMaterial(), 70));
  addPort(g, plan, kind);
  g.name = 'wall.isp';
  return g;
}
