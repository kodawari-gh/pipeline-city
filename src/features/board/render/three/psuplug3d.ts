// The mains cord's plug in the power supply's inlet (psu3d.ts).
import { CylinderGeometry, Group, Mesh } from 'three';
import { SEG, instanced } from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { CASE } from '../layout/layout';
import type * as basement3dTypes from './basement3d';
import type * as casekit3dTypes from './casekit3d';
import { prismX } from './gpukit3d';
import { FLANGE, MM, inletOf, mouth, psuBox, spanPts } from './psuform3d';

/** The grip's five ribs, from its back end at `gx`. */
function ribs(g: Group, gx: number, { grip, m }: { grip: casekit3dTypes.Span; m: ReturnType<typeof mat> }): void {
  for (let k = 0; k < 5; k++) {
    const x = gx + 2.5 * MM + k * 3 * MM,
      rib: casekit3dTypes.Span = {
        y0: grip.y0 - 0.5 * MM,
        y1: grip.y1 + 0.5 * MM,
        z0: grip.z0 - 0.5 * MM,
        z1: grip.z1 + 0.5 * MM,
        r: 3.8 * MM,
      };
    g.add(prismX({ x0: x, x1: x + 1.2 * MM }, { outline: spanPts(rib), holes: [] }, m));
  }
}

/** The strain relief behind the grip's end at `gx`: a taper, then four rings narrowing to the cord. */
function relief(g: Group, { x, y, z }: { x: number; y: number; z: number }, m: ReturnType<typeof mat>): void {
  const taper = new CylinderGeometry(5.8 * MM, 3.7 * MM, 16 * MM, SEG.drum).rotateZ(-Math.PI / 2),
    cone = new Mesh(taper, m);
  cone.position.set(x - 8 * MM, -y, z);
  g.add(cone);
  const rings = [0, 1, 2, 3].map((k) => ({
    x: x - 3 * MM - k * 3.4 * MM,
    y: -y,
    z,
    sx: 1.2 * MM,
    sy: (5.6 - k * 0.5) * MM,
    sz: (5.6 - k * 0.5) * MM,
  }));
  const disc = new CylinderGeometry(1, 1, 1, SEG.disc).rotateZ(Math.PI / 2);
  g.add(instanced(disc, m, rings));
}

/**
 * The mains cord's C13 plug in the inlet: its nose in the mouth, the grip with its ribs, the strain relief tapering to the cord (it leaves west,
 * `PLUG_TAIL` from the rear's face).
 */
export function mainsPlug(p: basement3dTypes.BasementPlan, visual: string): Group {
  const g = new Group(),
    i = inletOf(psuBox(p.psu, visual)),
    rx = CASE.x,
    face = rx - FLANGE,
    m = mat(0x13_15_18, { roughness: 0.55 }),
    nose = mouth(i, -0.25 * MM);
  g.add(prismX({ x0: face - 0.4 * MM, x1: rx + 6 * MM }, { outline: nose, holes: [] }, m));
  const grip: casekit3dTypes.Span = {
      y0: i.y - 11 * MM,
      y1: i.y + 11 * MM,
      z0: i.z - 15 * MM,
      z1: i.z + 15 * MM,
      r: 3.5 * MM,
    },
    gx = face - 0.4 * MM - 30 * MM;
  const hold = { x0: gx, x1: face - 0.4 * MM, bevel: 1.2 * MM };
  g.add(prismX(hold, { outline: spanPts(grip), holes: [] }, m));
  ribs(g, gx, { grip, m });
  relief(g, { x: gx, y: i.y, z: i.z }, m);
  return g;
}
