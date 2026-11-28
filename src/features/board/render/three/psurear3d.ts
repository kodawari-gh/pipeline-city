// The power supply's rear (psu3d.ts): the exhaust, the mains inlet, the rocker switch, the case's screws and the adapter plate.
import { Mesh, TorusGeometry } from 'three';
import type * as threeTypes from 'three';
import { SEG, rectBox } from '@/core/render/three/geometry';
import { NYLON, mat } from '@/core/render/three/materials';
import { CASE } from '../layout/layout';
import type * as basement3dTypes from './basement3d';
import { decalX, perfMat, screws, wallX } from './casekit3d';
import type * as casekit3dTypes from './casekit3d';
import { prismX } from './gpukit3d';
import { FLANGE, MM, inletOf, mouth, spanPts, switchOf } from './psuform3d';
import type * as formTypes from './psuform3d';

interface Point {
  y: number;
  z: number;
}

/** The honeycomb: from the tray side to the switch. */
function exhaust(g: threeTypes.Group, b: formTypes.PsuBox, M: formTypes.PsuMats): void {
  const rx = CASE.x,
    vent: casekit3dTypes.Span = {
      y0: b.y + 6 * MM,
      y1: b.y + b.h - 6 * MM,
      z0: b.z0 + 12 * MM,
      z1: switchOf(b).z - 11.5 * MM,
    },
    look = { metal: 0.4, rough: 0.5 };
  g.add(
    decalX(rx - 2, vent, -1, M.black),
    decalX(rx - 5, vent, -1, perfMat('hex', vent.z1 - vent.z0, vent.y1 - vent.y0, 120, 0x1b_1c_21, look)),
  );
}

/** The inlet: the flange proud of the face, the mouth's liner back to its floor, the pins out of the floor. */
function inlet(g: threeTypes.Group, i: Point, M: formTypes.PsuMats): void {
  const rx = CASE.x,
    flange: casekit3dTypes.Span = {
      y0: i.y - 11.5 * MM,
      y1: i.y + 11.5 * MM,
      z0: i.z - 15.5 * MM,
      z1: i.z + 15.5 * MM,
      r: 2 * MM,
    };
  const lip = { x0: rx - FLANGE, x1: rx, bevel: 0.4 * MM };
  g.add(prismX(lip, { outline: spanPts(flange), holes: [mouth(i, 0)] }, M.plastic));
  const floor = rx + 7 * MM,
    liner = mouth(i, 0.8 * MM),
    bottom = mouth(i, 0.4 * MM);
  g.add(prismX({ x0: rx, x1: floor }, { outline: liner, holes: [mouth(i, 0)] }, M.plastic));
  g.add(prismX({ x0: floor, x1: floor + 0.6 * MM }, { outline: bottom, holes: [] }, M.black));
  const pin = mat(0xb9_ba_bf, { metalness: 0.9, roughness: 0.28 }),
    pins = [
      [i.y + 2.6 * MM, i.z - 7 * MM, 1.2],
      [i.y + 2.6 * MM, i.z + 7 * MM, 1.2],
      [i.y - 3 * MM, i.z, 0.6],
    ] as const;
  for (const [y, z, front] of pins) {
    const blade = { x: rx + front * MM, y: y - 2 * MM, w: floor - rx - front * MM, h: 4 * MM };
    g.add(rectBox(blade, z - 0.8 * MM, z + 0.8 * MM, pin));
  }
}

/** The rocker switch: its bezel, the rocker (the "I" half pressed in), the marks. */
function rocker(g: threeTypes.Group, sw: Point, M: formTypes.PsuMats): void {
  const rx = CASE.x;
  const bezel: casekit3dTypes.Span = {
    y0: sw.y - 10.5 * MM,
    y1: sw.y + 10.5 * MM,
    z0: sw.z - 7.5 * MM,
    z1: sw.z + 7.5 * MM,
    r: MM,
  };
  const inner: casekit3dTypes.Span = {
    y0: sw.y - 8.5 * MM,
    y1: sw.y + 8.5 * MM,
    z0: sw.z - 5.5 * MM,
    z1: sw.z + 5.5 * MM,
    r: 0.5 * MM,
  };
  const frame = { x0: rx - 1.6 * MM, x1: rx, bevel: 0.3 * MM };
  g.add(prismX(frame, { outline: spanPts(bezel), holes: [spanPts(inner)] }, M.plastic));
  const rock = mat(0x13_15_18, { roughness: 0.42 }),
    white = mat(NYLON, { roughness: 0.5 }),
    half = (inner.y1 - inner.y0) / 2;
  g.add(rectBox({ x: rx - 0.4 * MM, y: inner.y0, w: 0.4 * MM, h: half }, inner.z0, inner.z1, rock));
  g.add(rectBox({ x: rx - 2.6 * MM, y: sw.y, w: 2.6 * MM, h: half }, inner.z0, inner.z1, rock));
  const bar = { x: rx - 0.5 * MM, y: sw.y - 6.5 * MM, w: 0.12 * MM, h: 4 * MM };
  g.add(rectBox(bar, sw.z - 0.4 * MM, sw.z + 0.4 * MM, white));
  const ring = new TorusGeometry(1.6 * MM, 0.32 * MM, SEG.cord, SEG.drum).rotateY(Math.PI / 2),
    o = new Mesh(ring, white);
  o.position.set(rx - 2.65 * MM, -(sw.y + 4.3 * MM), sw.z);
  g.add(o);
}

/** The four screw places in the corners of a face at `x`. */
function corners(s: { y: number; h: number; z0: number; z1: number }, x: number): casekit3dTypes.Spot[] {
  const at = [
    [0, 0],
    [0, 1],
    [1, 0],
    [1, 1],
  ] as const;
  return at.map(([a, c]) => ({
    x,
    y: -(s.y + 6 * MM + a * (s.h - 12 * MM)),
    z: c === 1 ? s.z1 - 6 * MM : s.z0 + 6 * MM,
  }));
}

/**
 * The rear, in the rear wall's opening: the unit's end through the wall to its face (flush with the wall's outside), the honeycomb exhaust over a
 * dark inside, the C14 inlet (its flange, the mouth's liner and floor, the three pins), the rocker switch (on: its "I" pressed in), the case's
 * screws; for an SFX unit in an ATX bay, the adapter plate over the bay's opening with the unit's opening cut in it.
 */
export function rear(
  g: threeTypes.Group,
  { u, b }: { u: basement3dTypes.BasementPlan['psu']; b: formTypes.PsuBox },
  M: formTypes.PsuMats,
): void {
  const rx = CASE.x,
    i = inletOf(b),
    e = 32,
    end: casekit3dTypes.Span = { y0: b.y + e, y1: b.y + b.h - e, z0: b.z0 + e, z1: b.z1 - e, r: 0.8 * MM },
    cut = mouth(i, 0.8 * MM);
  g.add(prismX({ x0: rx, x1: b.x }, { outline: spanPts(end), holes: [cut] }, M.body));
  exhaust(g, b, M);
  inlet(g, i, M);
  rocker(g, switchOf(b), M);
  // the case's four screws through the wall into the unit's corners (an SFX unit in an ATX bay: its own four, the adapter's four in the bay's corners)
  g.add(screws(corners(b, rx), 'x-', 3 * MM, M.screw));
  if (b.w < u.w) {
    // (the plate is the ATX unit's outline over the bay's opening, held by the ATX holes)
    const plate: casekit3dTypes.Span = { y0: u.y, y1: u.y + u.h, z0: u.z0, z1: u.z1, r: 1.5 * MM };
    g.add(wallX(rx - 1.5 * MM, rx, plate, [end], mat(0x1d_1e_22, { metalness: 0.5, roughness: 0.45 })));
    g.add(screws(corners(u, rx - 1.5 * MM), 'x-', 3 * MM, M.screw));
  }
}
