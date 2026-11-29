// The Full tower's cable cover (casetray3d.ts): a vented plate standing on the tray over the gutter's east side, on four screws.
import { CylinderGeometry } from 'three';
import type * as threeTypes from 'three';
import { SEG, instanced } from '@/core/render/three/geometry';
import type * as geometryTypes from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { CASE_BD, PSU } from '../../layout/layout';
import { NONE, perforated, ring, screws } from '../casekit3d';
import type * as casekit3dTypes from '../casekit3d';
import type * as casedetail3dTypes from '../casedetail3d';
import { TRAY_Z } from '../wires3d';
import { screwM } from './common';

export function cableCover(g: threeTypes.Group, f: casedetail3dTypes.Frame): void {
  const east = CASE_BD.x + CASE_BD.w,
    c: geometryTypes.RectLike = { x: east + 1660, y: f.yTop + 260, w: 400, h: PSU.y - f.yTop - 520 },
    zc = TRAY_Z + 90;
  const rim = mat(0x2a_2d_32, { metalness: 0.55, roughness: 0.4 });
  g.add(ring(c, 30, NONE, 26, zc - 6, zc + 8, rim));
  perforated(g, c, { z: zc, kind: 'hex', pitch: 60, tone: 0x2a_2d_33, metal: 0.55, rough: 0.45 });
  const posts: casekit3dTypes.Spot[] = [];
  for (const yy of [c.y + 80, c.y + c.h - 80]) {
    for (const xx of [c.x + 60, c.x + c.w - 60]) {
      posts.push({ x: xx, y: -yy, z: TRAY_Z });
    }
  }
  const post = new CylinderGeometry(26, 26, 90, SEG.rod).rotateX(Math.PI / 2).translate(0, 0, 45),
    steel = mat(0x2a_2d_32, { metalness: 0.55, roughness: 0.4 });
  g.add(instanced(post, steel, posts));
  const heads = posts.map(({ x, y }) => ({ x, y, z: zc + 8 }));
  g.add(screws(heads, 'z+', 40, screwM(f.kind)));
}
