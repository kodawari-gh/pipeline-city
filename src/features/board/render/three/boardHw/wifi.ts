// The Wi-Fi jacks over the rear I/O cover (boardhw3d.ts `ioCover`): each barrel through the wall, its nut inside, and a black lead bent down into
// the cover to the module.
import { SEG, rounded, tube } from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { barrel } from './barrel';
import type { IoCtx } from './coverCtx';
import type { IoShell } from './shells';

/** `H`: the cover's top. */
export function wifiJacks({ io, x0, xs, steelM, shellM }: IoCtx, shells: IoShell[], H: number): void {
  for (const [i, s] of shells.filter((x) => x.m === 'gold').entries()) {
    const y = (s.y0 + s.y1) / 2,
      z = (s.z0 + s.z1) / 2,
      xe = x0 + 90 + i * 60;
    io.add(
      barrel({ x0: xs, x1: x0 + 24, y, z, r: (s.y1 - s.y0) / 2, sides: SEG.chipRound }, shellM.gold),
      barrel({ x0, x1: x0 + 22, y, z, r: 26, sides: SEG.hexNut }, steelM),
    );
    const path = rounded(
      [
        [x0 + 20, -y, z],
        [xe, -y, z],
        [xe, -y, H - 10],
      ],
      50,
      SEG.cornerMid,
    );
    io.add(tube(path, { r: 9, sides: SEG.frameBar }, mat(0x1d_1e_22, { roughness: 0.6 })));
  }
}
