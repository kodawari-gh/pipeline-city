// The round and square pieces of the rear connectors that run along x (boardhw3d.ts `ioCover`).
import { CylinderGeometry, Mesh } from 'three';
import type * as threeTypes from 'three';
import { SEG, place, rectBox } from '@/core/render/three/geometry';
import { wallX } from '../casekit3d';
import type { IoCtx } from './coverCtx';
import type { IoShell } from './shells';

interface Barrel {
  x0: number;
  x1: number;
  y: number;
  z: number;
  r: number;
  sides?: number;
}

/** A barrel along x from x0 to x1 round the layout point (y, z). */
export function barrel({ x0, x1, y, z, r, sides = SEG.roundCap }: Barrel, m: threeTypes.Material): Mesh {
  const o = new Mesh(new CylinderGeometry(r, r, x1 - x0, sides).rotateZ(Math.PI / 2), m);
  o.position.set((x0 + x1) / 2, -y, z);
  return place(o);
}

/** A shell through the wall, from the shield's back to `into`; the RJ45's a hollow sleeve round the jack's insert. */
export function wallShell({ xs, shellM }: IoCtx, s: IoShell, into: number): threeTypes.Object3D {
  const m = shellM[s.m];
  if (s.hollow === true) {
    return wallX(xs, into, s, [{ y0: s.y0 + 4, y1: s.y1 - 4, z0: s.z0 + 4, z1: s.z1 - 4 }], m);
  }
  if (s.round) {
    return barrel({ x0: xs, x1: into, y: (s.y0 + s.y1) / 2, z: (s.z0 + s.z1) / 2, r: (s.y1 - s.y0) / 2 }, m);
  }
  return rectBox({ x: xs, y: s.y0, w: into - xs, h: s.y1 - s.y0 }, s.z0, s.z1, m);
}
