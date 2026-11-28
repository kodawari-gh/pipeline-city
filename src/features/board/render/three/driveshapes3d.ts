// The SATA drives' sizes, looks and shapes in the drive's own frame (y up): see drive3d.ts.
import { CylinderGeometry, Mesh } from 'three';
import type * as threeTypes from 'three';
import { SEG, extrude, place, rectBox } from '@/core/render/three/geometry';
import type { V3 } from '@/core/render/three/rope';
import { outlinePts, shapeOf } from './casekit3d';
import { MM } from './pcbkit3d';

export const m = (v: number): number => v * MM;

/** The two sizes, in mm: across, tall, long. */
export const HDD_MM = { w: 101.6, t: 26.1, l: 147 } as const;
export const SSD_MM = { w: 69.85, t: 7, l: 100 } as const;

/** What a drive prints on its label. */
export interface DriveLook {
  name: string;
  capacityBytes: number;
}

export interface DriveModel {
  root: threeTypes.Group;
  /** The material the machine lights with the drive's state (the hard disk's cast base, the SSD's top shell). */
  body: threeTypes.MeshStandardMaterial;
  /** Its size in units: across, tall, long. */
  w: number;
  t: number;
  l: number;
  /** The mouths of its receptacles (its own frame, at its back end): a cable's plug goes in along +z. */
  data: V3;
  power: V3;
}

/** A box over x0..x1, y0..y1 and z0..z1. */
export const box = (
  at: { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number },
  mt: threeTypes.Material,
): Mesh => rectBox({ x: at.x0, y: -at.y1, w: at.x1 - at.x0, h: at.y1 - at.y0 }, at.z0, at.z1, mt);

/** An outline across the drive (x, z), its corners rounded by r. */
export const xz = (at: { x0: number; z0: number; x1: number; z1: number }, r: number): threeTypes.Vector2[] =>
  outlinePts({ x: at.x0, y: -at.z1, w: at.x1 - at.x0, h: at.z1 - at.z0 }, r);

/** An outline on an end (x, y up). */
export const xy = (at: { x0: number; y0: number; x1: number; y1: number }, r: number): threeTypes.Vector2[] =>
  outlinePts({ x: at.x0, y: -at.y1, w: at.x1 - at.x0, h: at.y1 - at.y0 }, r);

/** A flat piece with the (x, z) outline `pts` from y0 up to y1, its edges rounded by `bevel`. */
export function flat(
  pts: threeTypes.Vector2[],
  mt: threeTypes.Material,
  { y0, y1, bevel = 0, holes = [] }: { y0: number; y1: number; bevel?: number; holes?: threeTypes.Vector2[][] },
): Mesh {
  const b = Math.max(0, Math.min(bevel, (y1 - y0) / 2.2));
  const g = extrude(shapeOf(pts, holes), {
    depth: y1 - y0 - 2 * b,
    bevelEnabled: b > 0,
    bevelThickness: b,
    bevelSize: b,
    bevelOffset: -b,
    bevelSegments: SEG.bevel,
    curveSegments: SEG.holeCurve,
  });
  // (the shape's (u, v) is (x, z); the extrusion runs down from the top)
  g.translate(0, 0, b)
    .rotateX(Math.PI / 2)
    .translate(0, y1, 0);
  return place(new Mesh(g, mt));
}

/** A flat piece with the (x, z) outline `pts` from y0 up to y1, its edges sharp. */
export function plate(
  pts: threeTypes.Vector2[],
  mt: threeTypes.Material,
  { y0, y1, holes = [] }: { y0: number; y1: number; holes?: threeTypes.Vector2[][] },
): Mesh {
  const g = extrude(shapeOf(pts, holes), {
    depth: y1 - y0,
    bevelEnabled: false,
    curveSegments: SEG.holeCurve,
  });
  g.rotateX(Math.PI / 2).translate(0, y1, 0);
  return place(new Mesh(g, mt));
}

/** An upright cylinder of radius r at (x, z) from y0 up to y1, of `n` sides. */
export function disc(
  { x, z, r }: { x: number; z: number; r: number },
  mt: threeTypes.Material,
  { y0, y1, n = SEG.drum }: { y0: number; y1: number; n?: number },
): Mesh {
  const g = new CylinderGeometry(r, r, y1 - y0, n).translate(x, (y0 + y1) / 2, z);
  return place(new Mesh(g, mt));
}
