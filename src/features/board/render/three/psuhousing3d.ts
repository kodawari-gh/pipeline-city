// The power supply's housing (psu3d.ts): its materials, the cover with its seam and screws, the rating label and the maker's badge.
import type * as threeTypes from 'three';
import { rectBox, softBox } from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { decal, decalTop, grain, screws, tiled } from './casekit3d';
import { decalMat } from './pcbmask3d';
import { MM } from './psuform3d';
import type * as formTypes from './psuform3d';
import { ratingLabel, sideBadge } from './psulabel3d';

export function psuMats(): formTypes.PsuMats {
  return {
    body: mat(0x13_15_18, { metalness: 0.35, roughness: 0.55, bumpMap: tiled(grain(), 6, 6), bumpScale: 0.5 }),
    black: mat(0x05_06_08, { roughness: 0.92 }),
    plastic: mat(0x13_15_18, { roughness: 0.58 }),
    bezel: mat(0x05_06_08, { roughness: 0.66 }),
    screw: mat(0x2a_2d_32, { metalness: 0.75, roughness: 0.32 }),
  };
}

/** The cover over the base: with a fan, it stops over the fan's cavity `cav` deep. */
export function cover(
  g: threeTypes.Group,
  b: formTypes.PsuBox,
  { cav, M }: { cav: number; M: formTypes.PsuMats },
): void {
  g.add(softBox({ x: b.x, y: b.y, w: b.w, h: b.h - cav }, b.z0, b.z1, M.body, 1.4 * MM));
}

/** The seam between the cover and the base along both sides, the cover's two screws each side. */
export function seam(g: threeTypes.Group, b: formTypes.PsuBox, M: formTypes.PsuMats): void {
  const line = { x: b.x + 1.5 * MM, y: b.y + b.h - 7 * MM, w: b.w - 3 * MM, h: 0.35 * MM };
  for (const [z0, z1, f] of [
    [b.z1, b.z1 + 3, 'z+'],
    [b.z0 - 3, b.z0, 'z-'],
  ] as const) {
    g.add(rectBox(line, z0, z1, M.black));
    const z = f === 'z+' ? b.z1 : b.z0,
      spots = [b.x + 9 * MM, b.x + b.w - 9 * MM].map((x) => ({ x, y: -(b.y + 5 * MM), z }));
    g.add(screws(spots, f, 2.4 * MM, M.screw));
  }
}

/** The rating label on the top (its west part, `lw` by `ld`), the badge on the glass side. */
export function prints(
  g: threeTypes.Group,
  b: formTypes.PsuBox,
  { visual, watts, lw, ld }: { visual: string; watts: number; lw: number; ld: number },
): void {
  const mid = (b.z0 + b.z1) / 2,
    label = decalMat(ratingLabel(visual, watts), { rough: 0.55 });
  g.add(decalTop(b.y - 3, b.x + 7 * MM, b.x + 7 * MM + lw, mid - ld / 2, mid + ld / 2, label));
  const bw = b.w - 16 * MM,
    bh = Math.min(b.h - 22 * MM, bw * 0.42),
    px = { wpx: 1024, hpx: Math.round((1024 * bh) / bw) },
    face = sideBadge({ visual, watts }, px),
    badge = decalMat(face, { cut: true, rough: 0.45 });
  g.add(decal({ x: b.x + 8 * MM, y: b.y + 6 * MM, w: bw, h: bh }, b.z1 + 4, badge));
}
