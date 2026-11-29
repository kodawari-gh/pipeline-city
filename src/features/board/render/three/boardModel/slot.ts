// A PCIe slot of the board model (boardmodel3d.ts).
import { BoxGeometry, Group } from 'three';
import type * as threeTypes from 'three';
import { instanced, rectBox } from '@/core/render/three/geometry';
import type * as geometryTypes from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { BOARD_Z } from '@/features/room/render/three/roomplan';
import { outlinePts, shapeOf, slab } from '../casekit3d';

const gold = () => mat(0xd4_af_5f, { metalness: 1, roughness: 0.25 });

/**
 * A PCIe slot built whole (the 2D draws it from above: `pcieSlot`): the moulded housing with its card groove, split by the key, a dark floor in
 * the groove and a gold contact down each wall at every pin (20 apart, as the drawing's pins).
 */
export function pcieSlot(r: geometryTypes.RectLike, body: threeTypes.Material): Group {
  const g = new Group(),
    z1 = BOARD_Z + 140,
    floor = BOARD_Z + 40,
    sy = r.y + 16,
    sh = 26,
    x0 = r.x + 40,
    x1 = r.x + r.w - 50,
    key = r.x + Math.min(r.w * 0.2, 700);
  const holes = [
    { x: x0, y: sy, w: key - x0, h: sh },
    { x: key + 18, y: sy, w: x1 - key - 18, h: sh },
  ];
  const outline = outlinePts(r, 10),
    shape = shapeOf(
      outline,
      holes.map((h) => outlinePts(h, 3)),
    );
  g.add(slab(shape, BOARD_Z, z1, body, 4));
  g.add(rectBox({ x: x0, y: sy, w: x1 - x0, h: sh }, BOARD_Z, floor, mat(0x05_06_08, { roughness: 0.85 })));
  const pins: { x: number; y: number; z: number; sx: number; sy: number; sz: number }[] = [];
  for (let x = r.x + 52; x < x1 - 6; x += 20) {
    if (x < key - 6 || x > key + 24) {
      for (const y of [sy + 1.5, sy + sh - 1.5]) {
        pins.push({ x, y: -y, z: floor + 44, sx: 8, sy: 3, sz: 80 });
      }
    }
  }
  g.add(instanced(new BoxGeometry(1, 1, 1), gold(), pins));
  return g;
}
