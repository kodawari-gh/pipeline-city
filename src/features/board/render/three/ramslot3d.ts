// A memory socket over its 2D rect (ram3d.ts has the sticks that stand in it).
import { Group } from 'three';
import type * as threeTypes from 'three';
import { rectBox, softBox } from '@/core/render/three/geometry';
import type * as geometryTypes from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { BOARD_Z } from '@/features/room/render/three/roomplan';
import { END, LATCH_Z, NOTCH_R, SLOT_W, TOP, Z0 } from './ramspec3d';

/** The width of the groove the fingers sit in. */
const GROOVE = 36;

/** The latches: a lever on a pivot at each end of the housing, its hook over the stick's end notch when closed. */
function latchPair(r: geometryTypes.RectLike, open: number, m: threeTypes.MeshStandardMaterial): Group {
  const latches = new Group(),
    cx = r.x + r.w / 2;
  for (const end of [-1, 1] as const) {
    const pivot = new Group(),
      hy = end < 0 ? r.y : r.y + r.h;
    pivot.position.set(cx, -hy, BOARD_Z);
    pivot.rotation.x = end * open;
    pivot.userData['latchEnd'] = end; // (Build my PC swings it open for a stick on its way out: `buildmode3d.ts`)
    const lever = { x: -SLOT_W / 2 + 4, y: end < 0 ? -34 : 0, w: SLOT_W - 8, h: 34 };
    const arm = softBox(lever, 0, LATCH_Z - BOARD_Z, m, 8);
    const claw = { x: -11, y: end < 0 ? 0 : -(END + NOTCH_R + 2), w: 22, h: END + NOTCH_R + 2 };
    const hook = rectBox(claw, LATCH_Z - BOARD_Z - 30, LATCH_Z - BOARD_Z - 8, m);
    const grip = { x: -SLOT_W / 2 + 4, y: end < 0 ? -48 : 14, w: SLOT_W - 8, h: 34 };
    const tab = softBox(grip, LATCH_Z - BOARD_Z - 20, LATCH_Z - BOARD_Z, m, 8);
    pivot.add(arm, hook, tab);
    latches.add(pivot);
  }
  return latches;
}

/** A memory socket over its 2D rect: the housing with its groove, the gold contacts down in it, the key, and a latch at each end (open when empty). */
export function dimmSlot(
  r: geometryTypes.RectLike,
  empty: boolean,
  colors: { tone?: number; latch?: number } = {},
): { housing: Group; latches: Group } {
  const { tone = 0x1a_1d_24, latch = 0x2c_32_42 } = colors,
    cx = r.x + r.w / 2,
    housing = new Group();
  const body = mat(tone, { roughness: 0.55 }),
    dark = mat(0x05_06_08, { roughness: 0.8 }),
    gold = mat(0xd4_af_5f, { metalness: 1, roughness: 0.25 });
  const shell = { x: cx - SLOT_W / 2, y: r.y, w: SLOT_W, h: r.h };
  housing.add(softBox(shell, BOARD_Z, TOP, body, 10));
  const groove = { x: cx - GROOVE / 2, y: r.y + 18, w: GROOVE, h: r.h - 36 };
  housing.add(rectBox(groove, Z0 - 4, TOP + 1, dark));
  for (const s of [-1, 1]) {
    const contacts = { x: cx + s * (GROOVE / 2 - 3) - 2, y: r.y + 24, w: 4, h: r.h - 48 };
    housing.add(rectBox(contacts, Z0 + 6, TOP - 6, gold));
  }
  const key = { x: cx - GROOVE / 2, y: r.y + r.h * 0.42, w: GROOVE, h: 12 };
  housing.add(rectBox(key, Z0 - 4, Z0 + 26, body));
  const latchM = mat(latch, { roughness: 0.5 });
  return { housing, latches: latchPair(r, empty ? 0.5 : 0, latchM) };
}
