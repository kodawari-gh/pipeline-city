// The board model's lit displays (boardmodel3d.ts): the top board's POST code display and its RGB strip.
import { BoxGeometry, DataTexture, Group, Mesh, NearestFilter, SRGBColorSpace } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { must } from '@/core/render/must';
import { place, rectBox, softBox } from '@/core/render/three/geometry';
import type * as geometryTypes from '@/core/render/three/geometry';
import { lerpHex, mat } from '@/core/render/three/materials';
import type { Theme } from '@/core/render/theme';
import { BOARD_Z } from '@/features/room/render/three/roomplan';
import { hexNum } from '../../skins';
import { light } from '../fans3d';
import type * as fans3dTypes from '../fans3d';
import { grow, lamp } from './common';

/** The segments as the 2D lays them (`[x, y, w, h]` in a digit's cell): top, middle, bottom, upper left, upper right, lower left, lower right. */
const SEGMENTS = [
  [10, 10, 70, 10],
  [10, 70, 70, 10],
  [10, 130, 70, 10],
  [4, 18, 10, 50],
  [74, 18, 10, 50],
  [4, 78, 10, 50],
  [74, 78, 10, 50],
] as const;
/** The lit segments of each digit: A, 0. */
const LIT = [
  [1, 1, 0, 1, 1, 1, 1],
  [1, 0, 1, 1, 1, 1, 1],
] as const;

/** The top board's POST code display (`GEO.dbg`): a black housing, a smoked window, two seven-segment digits reading A0 (boot done) in the theme's amber. */
export function debugDisplay(d: geometryTypes.RectLike, T: Theme, lamps: fans3dTypes.Spin[]): Group {
  const g = new Group(),
    top = BOARD_Z + 90,
    on = lamp(lamps, { color: hexNum(T.ld), k: 1.1 }),
    off = mat(0x13_15_18, { roughness: 0.5 });
  g.add(softBox(d, BOARD_Z, top, mat(0x05_06_08, { roughness: 0.45 }), 8));
  for (let k = 0; k < 2; k++) {
    const lit = must(LIT[k], 'digit');
    for (const [i, [a, b, w, h]] of SEGMENTS.entries()) {
      const cell = { x: d.x + 24 + k * 134 + a, y: d.y + 14 + b * 0.82, w, h };
      g.add(rectBox(cell, top, top + 3, lit[i] === 1 ? on : off));
    }
  }
  const glass = mat(0x1d_1e_22, { transparent: true, opacity: 0.18, roughness: 0.1, metalness: 0.2 });
  g.add(rectBox(grow(d, -8), top + 4, top + 6, glass));
  return g;
}

/**
 * The top board's RGB strip along its south edge (`GEO.rgb`): 44 LEDs fading from the theme's teal to its pink under a frosted light pipe.
 * The LEDs are one mesh and one lamp (LOD-02: they were 44 draws at every zoom): each LED's uvs sit on its own texel of a 44 x 1 emissive map,
 * so it glows its own colour, and the lamp's white emissive scales them all as each lamp's own colour did.
 */
export function rgbStrip(r: geometryTypes.RectLike, T: Theme, lamps: fans3dTypes.Spin[]): Group {
  const g = new Group(),
    n = 44,
    a = hexNum(T.alu),
    b = hexNum(T.br),
    y = r.y + r.h / 2,
    z = BOARD_Z + 22;
  g.add(softBox(r, BOARD_Z, BOARD_Z + 18, mat(0x13_15_18, { roughness: 0.6 }), 6));
  const px = new Uint8Array(4 * n),
    leds: BoxGeometry[] = [];
  for (let k = 0; k < n; k++) {
    const c = lerpHex(a, b, k / (n - 1)),
      box = new BoxGeometry(24, 24, 8).translate(r.x + (k * r.w) / (n - 1), -y, z),
      uv = must(box.attributes['uv'], 'LED uv');
    px.set([(c >> 16) & 255, (c >> 8) & 255, c & 255, 255], 4 * k);
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, (k + 0.5) / n, 0.5);
    }
    leds.push(box);
  }
  const map = new DataTexture(px, n, 1);
  map.colorSpace = SRGBColorSpace;
  map.magFilter = NearestFilter;
  map.minFilter = NearestFilter;
  map.generateMipmaps = false;
  map.needsUpdate = true;
  const m = mat(0x13_15_18, { emissive: 0xff_ff_ff, emissiveMap: map, emissiveIntensity: 1.4, roughness: 0.35 });
  lamps.push(light(m, 0xff_ff_ff, 1.4));
  const merged = mergeGeometries(leds);
  g.add(place(new Mesh(merged, m)));
  for (const x of leds) {
    x.dispose();
  }
  // (a dark smoked pipe: a pale one turns every LED white)
  const pipe = mat(0x2a_2d_32, { transparent: true, opacity: 0.22, roughness: 0.3 });
  g.add(softBox(grow(r, -4), BOARD_Z + 26, BOARD_Z + 44, pipe, 8));
  return g;
}
