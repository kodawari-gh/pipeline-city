// The tie-downs of the tray (casetray3d.ts): the stamped bridges in two columns, and the better cases' Velcro straps under them.
import { Group, Shape } from 'three';
import { SEG, extrude, instanced, rectBox } from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { CASE_BD } from '../../layout/layout';
import { kindTone } from '../casedetail3d';
import type * as casedetail3dTypes from '../casedetail3d';
import { TRAY_Z } from '../wires3d';
import { strapTone } from './common';

/** A tie-down bridge stamped up out of the sheet: two feet and an arch a strap goes under, standing along +z, centred on its spot. */
function tieBridge(): Shape {
  const s = new Shape();
  for (const [i, [x, y]] of (
    [
      [-100, 0],
      [-64, 0],
      [-50, 44],
      [50, 44],
      [64, 0],
      [100, 0],
      [100, 12],
      [72, 12],
      [60, 62],
      [-60, 62],
      [-72, 12],
      [-100, 12],
    ] as const
  ).entries()) {
    if (i) {
      s.lineTo(x, y);
    } else {
      s.moveTo(x, y);
    }
  }
  s.closePath();
  return s;
}

/** The tie-downs, added to `g`: two columns, the first against the board's east edge, the second past the cable holes. Returns the straps' spots. */
export function tieDowns(g: Group, kind: casedetail3dTypes.Frame['kind']): { x: number; y: number }[] {
  const bd = CASE_BD,
    east = bd.x + bd.w,
    bridges: { x: number; y: number; z: number; rz: number }[] = [],
    straps: { x: number; y: number }[] = [];
  for (let y = bd.y + 360; y < bd.y + bd.h - 240; y += 900) {
    bridges.push({ x: east + 190, y: -y, z: TRAY_Z, rz: 0 }, { x: east + 1250, y: -y, z: TRAY_Z, rz: 0 });
    straps.push({ x: east + 1250, y });
  }
  const bridge = extrude(tieBridge(), {
    depth: 84,
    bevelEnabled: true,
    bevelSize: 3,
    bevelThickness: 3,
    bevelSegments: SEG.bevelFlat,
  })
    .translate(0, 0, -42)
    .rotateX(Math.PI / 2);
  const steel = mat(kindTone(kind), { metalness: 0.5, roughness: 0.45 });
  g.add(instanced(bridge, steel, bridges));
  return straps;
}

/**
 * The Velcro straps of the better cases, waiting open under their bridges: a black band down from the bridge with its pull tab. Their meshes go
 * straight into the tray's group, in its frame: the straps then merge with the tray's still meshes (`mergeSiblings`).
 */
export function velcroStraps(g: Group, spots: readonly { x: number; y: number }[], acc: number): void {
  const band = mat(0x13_15_18, { roughness: 1 }),
    tab = mat(strapTone(acc), { roughness: 0.75 });
  for (const [i, s] of spots.entries()) {
    const o = new Group(),
      lean = (i % 2 ? 1 : -1) * 0.05;
    o.position.set(s.x, -s.y, TRAY_Z);
    o.rotation.z = lean;
    o.add(
      rectBox({ x: -40, y: -40, w: 80, h: 400 }, 16, 24, band),
      rectBox({ x: -40, y: 360, w: 80, h: 44 }, 16, 25, tab),
    );
    o.add(rectBox({ x: -40, y: 60, w: 80, h: 110 }, 24, 26, mat(0x1d_1e_22, { roughness: 1 })));
    o.updateMatrix();
    // (adding a child to `g` takes it out of `o`)
    for (let [c] = o.children; c; [c] = o.children) {
      c.applyMatrix4(o.matrix);
      g.add(c);
    }
  }
}
