// The moulded cover over the rear connectors (boardhw3d.ts `ioCover`), as high as the port stacks: plain (Basic: black; Mainstream: a teal line
// down its inner edge), or the Enthusiast's armour. A stack taller than the cover (the Basic's legacy ports) rises through its top in bare steel.
import { BoxGeometry } from 'three';
import type * as threeTypes from 'three';
import { instanced, rectBox, softBox } from '@/core/render/three/geometry';
import type * as geometryTypes from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { BOARD_Z } from '@/features/room/render/three/roomplan';
import { hexNum } from '../../skins';
import { armourTop } from './armour';
import type { IoCtx } from './coverCtx';
import { housing } from './coverStacks';
import type { IoShell, IoStack } from './shells';
import { wifiJacks } from './wifi';

/** `body`: the cover's footprint, `H`: its top. */
function vents({ io, ir, x0, sk }: IoCtx, body: geometryTypes.RectLike, H: number): void {
  const reach = sk.ioCover === 'armour' ? 0.3 : 1,
    slots: { x: number; y: number; z: number; sx: number; sy: number; sz: number }[] = [];
  for (let y = ir.y + 140; y < ir.y + ir.h * reach - 140; y += 64) {
    slots.push({ x: x0 + body.w * 0.45, y: -y, z: H, sx: body.w * 0.5, sy: 24, sz: 10 });
  }
  io.add(instanced(new BoxGeometry(1, 1, 1), mat(0x05_06_08, { roughness: 0.7 }), slots));
}

/** The cover's lit or coloured line: the armour's glow, else the accent line of the better boards. */
function trim(c: IoCtx, body: geometryTypes.RectLike, H: number): threeTypes.MeshStandardMaterial | null {
  const { io, ir, x0, sk, tier } = c;
  if (sk.ioCover === 'armour') {
    return armourTop(c, body, H);
  }
  if (sk.accent && tier >= 2) {
    const accent = mat(hexNum(sk.accent), { roughness: 0.4 });
    io.add(rectBox({ x: x0 + body.w - 20, y: ir.y + 120, w: 8, h: ir.h - 240 }, H - 60, H + 1, accent));
  }
  return null;
}

/** Gives the glow of the cover's lit line, or null. */
export function mouldedCover(c: IoCtx, shells: IoShell[], stacks: IoStack[]): threeTypes.MeshStandardMaterial | null {
  const H = BOARD_Z + 720,
    body = { ...c.ir, x: c.x0, w: c.inW },
    coverM = mat(hexNum(c.sk.sink), { metalness: 0.4, roughness: 0.48 });
  c.io.add(softBox(body, BOARD_Z, H, coverM, 30));
  for (const st of stacks) {
    if (st.top > H - 30) {
      housing(c, st, H - 40);
    }
  }
  vents(c, body, H);
  const glow = trim(c, body, H);
  wifiJacks(c, shells, H);
  return glow;
}
