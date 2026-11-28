// The notebook and its pen on the desk (`props3d.ts`).
import { Color, Group } from 'three';
import { SEG, rectBox, rod, softBox } from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { PAPER, RUNNER } from './palette';
import type { DeskSpot } from './propUnits';

/** A closed notebook with its elastic band and a pen on it, lying askew on the desk (turned `a` about the vertical). */
export function notebook({ x, deskY, z }: DeskSpot, a: number): Group {
  const g = new Group(),
    cover = mat(0x4e_53_60, { roughness: 0.7 }),
    pages = mat(PAPER, { roughness: 0.9 }),
    band = mat(0x1d_1e_22, { roughness: 0.6 });
  g.add(
    softBox({ x: -1700, y: -60, w: 3400, h: 60 }, -2300, 2300, cover, 25),
    softBox({ x: -1700, y: -400, w: 3400, h: 60 }, -2300, 2300, cover, 25),
  );
  g.add(
    rectBox({ x: -1640, y: -340, w: 3290, h: 280 }, -2250, 2250, pages),
    softBox({ x: -1770, y: -400, w: 160, h: 400 }, -2300, 2300, cover, 70),
  );
  g.add(rectBox({ x: 1150, y: -410, w: 90, h: 420 }, -2310, 2310, band));
  // the pen: a barrel, its cap with a clip
  const ink = new Color(RUNNER).getHex(),
    barrel = mat(ink, { roughness: 0.35 }),
    steel = mat(0xb9_ba_bf, { metalness: 0.85, roughness: 0.25 });
  g.add(
    rod([-700, 490, -1500], [500, 490, 900], 85, barrel, SEG.arm),
    rod([500, 490, 900], [760, 490, 1420], 92, steel, SEG.arm),
    rod([-700, 490, -1500], [-790, 490, -1680], 50, steel, SEG.frameBar),
  );
  g.add(rod([560, 590, 980], [760, 590, 1380], 22, steel, SEG.thinTube));
  g.position.set(x, -deskY, z);
  g.rotation.y = a;
  return g;
}
