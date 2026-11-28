// A stack's housing behind the rear I/O shield, and the pins of all of them (boardhw3d.ts `ioCover`).
import { BoxGeometry } from 'three';
import { instanced, rectBox, softBox } from '@/core/render/three/geometry';
import type * as geometryTypes from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { BOARD_Z } from '@/features/room/render/three/roomplan';
import { grow } from '../boardModel/common';
import type { IoCtx } from './coverCtx';
import type { IoStack } from './shells';

interface Housing {
  st: IoStack;
  /** The depth it stands from: the board, or inside a cover it rises through. */
  from: number;
  foot: geometryTypes.RectLike;
}

/** Steel over the black audio block where the stack starts with the jacks. */
function stackBox({ io, plastic, steelM }: IoCtx, { st, from, foot }: Housing): void {
  if (st.base >= st.top) {
    io.add(softBox(foot, from, st.top, plastic, 8));
    return;
  }
  if (st.base > from) {
    io.add(softBox(foot, from, st.base, plastic, 8));
  }
  io.add(softBox(foot, Math.max(from, st.base), st.top, steelM, 6));
}

/** The seam under each stacked port, the spring tabs on top. */
function seamsAndTabs({ io, x0, dark, steelM }: IoCtx, { st, from, foot }: Housing): void {
  for (const s of st.shells) {
    if (s.z0 - 30 > Math.max(from, st.base) + 40) {
      io.add(rectBox(grow(foot, 1.5), s.z0 - 34, s.z0 - 28, dark));
    }
  }
  const n = Math.max(1, Math.round(foot.h / 140));
  for (let k = 0; k < n; k++) {
    const tab = { x: x0 + 26, y: foot.y + ((k + 0.5) * foot.h) / n - 12, w: 40, h: 24 };
    io.add(rectBox(tab, st.top, st.top + 6, steelM));
  }
}

/** On the board: a solder leg each side and the back's insert with its pins bent down. */
function legs({ io, xb, steelM, plastic, pins }: IoCtx, foot: geometryTypes.RectLike): void {
  const Z = BOARD_Z;
  for (const y of [foot.y - 8, foot.y + foot.h]) {
    io.add(rectBox({ x: xb - 80, y, w: 30, h: 8 }, Z, Z + 70, steelM));
  }
  io.add(rectBox({ x: xb - 2, y: foot.y + 14, w: 6, h: foot.h - 28 }, Z + 24, Z + 120, plastic));
  for (let y = foot.y + 24; y < foot.y + foot.h - 20; y += 26) {
    pins.push(
      { x: xb + 10, y: -y, z: Z + 22, sx: 6, sy: 6, sz: 44 },
      { x: xb + 5, y: -y, z: Z + 42, sx: 14, sy: 6, sz: 5 },
    );
  }
}

/** A stack's housing from `from` up (the board, or inside a cover it rises through). */
export function housing(c: IoCtx, st: IoStack, from: number): void {
  const foot = { x: c.x0 + 2, y: st.y0 - 4, w: c.xb - c.x0 - 2, h: st.y1 - st.y0 + 8 },
    h = { st, from, foot };
  stackBox(c, h);
  seamsAndTabs(c, h);
  if (from === BOARD_Z) {
    legs(c, foot);
  }
}

export function addPins({ io, pins }: IoCtx): void {
  if (pins.length > 0) {
    io.add(instanced(new BoxGeometry(1, 1, 1), mat(0xb9_ba_bf, { metalness: 0.8, roughness: 0.3 }), pins));
  }
}
