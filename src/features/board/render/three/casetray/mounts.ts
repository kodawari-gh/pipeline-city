// The standoff positions of the tray (casetray3d.ts): the studs under the board, the free threaded holes, the stamped marks.
import { CylinderGeometry, Group } from 'three';
import { SEG, instanced } from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { BOARD_Z } from '@/features/room/render/three/roomplan';
import { standoffs } from '@/features/room/render/desk/props/case';
import type { CaseKind } from '@/features/room/render/shell/casedecor';
import { TRAY_Z } from '../wires3d';
import { PANEL } from './common';
import { stampedMarks } from './marks';

type Holes = readonly (readonly [number, number])[];

/** A short cylinder standing off the tray along +z. */
const up = (r: number, n: number, len: number) => new CylinderGeometry(r, r, len, n).rotateX(Math.PI / 2);

/** A brass hex stud up to the board's underside at each of `used`. */
function studs(used: Holes): Group['children'] {
  const h = BOARD_Z - 60 - TRAY_Z,
    brass = mat(0xd4_af_5f, { metalness: 0.65, roughness: 0.5 }),
    bore = mat(0x1d_1e_22, { roughness: 0.8 });
  const stems = used.map(([x, y]) => ({ x, y: -y, z: TRAY_Z + h / 2 })),
    tops = used.map(([x, y]) => ({ x, y: -y, z: TRAY_Z + h + 1 }));
  return [instanced(up(58, 6, h), brass, stems), instanced(up(24, SEG.part, 2), bore, tops)];
}

/** A threaded hole at each of the case's positions the board does not use. */
function threadedHoles(used: Holes): Group['children'] {
  const z = TRAY_Z + PANEL,
    free = standoffs().filter(([x, y]) => !used.some(([a, b]) => a === x && b === y));
  if (free.length === 0) {
    return [];
  }
  const zinc = mat(0x95_9a_a3, { metalness: 0.75, roughness: 0.42 }),
    dark = mat(0x05_06_08, { roughness: 0.85 });
  const bosses = free.map(([x, y]) => ({ x, y: -y, z: z + 1 })),
    bores = free.map(([x, y]) => ({ x, y: -y, z: z + 3 }));
  return [instanced(up(46, SEG.post, 3), zinc, bosses), instanced(up(26, SEG.part, 3), dark, bores)];
}

/** The tray under the board: a brass hex stud up to the board's underside at each of `used` (the fitted board's holes), a threaded hole at the case's other positions, and each position's stamped mark. */
export function mounts(used: Holes, kind: CaseKind): Group {
  const g = new Group();
  g.add(...studs(used), ...threadedHoles(used), ...stampedMarks(kind === 'oem' ? '#959aa3' : '#8d929c'));
  return g;
}
