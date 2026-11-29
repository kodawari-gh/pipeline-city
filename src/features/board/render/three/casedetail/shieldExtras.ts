// The buttons and the extra jacks of the better boards on the I/O shield (shield.ts); look only.
import { SEG } from '@/core/render/three/geometry';
import { NYLON, mat } from '@/core/render/three/materials';
import { BOARD_Z } from '@/features/room/render/three/roomplan';
import { IO_EXTRA, IO_Z } from '../boardhw3d';
import { wallX } from '../casekit3d';
import { boxW, drumX } from './common';
import type * as shieldCtxTypes from './shieldCtx';

/** A round push button in its coloured ring, at layout `y`, depth `z`. */
function button({ g, x }: shieldCtxTypes.Shield, at: { y: number; z: number }, ring: number): void {
  const { y, z } = at;
  g.add(
    drumX({ x: x - 12, y: -y, z }, { r: 26, len: 8 }, mat(ring, { roughness: 0.45 })),
    drumX({ x: x - 16, y: -y, z }, { r: 18, len: 10 }, mat(0x1d_1e_22, { roughness: 0.5 })),
  );
}

/** The antenna jacks, each an SMA: the hex nut on the plate, the threaded barrel, the white insulator and the centre socket at its mouth. */
function wifiJacks({ g, x, gold }: shieldCtxTypes.Shield): void {
  const nickel = mat(0xb9_ba_bf, { metalness: 0.85, roughness: 0.3 }),
    ptfe = mat(NYLON, { roughness: 0.6 });
  for (const dz of IO_EXTRA.wifi.z) {
    const y = -IO_EXTRA.wifi.y,
      z = BOARD_Z + dz;
    g.add(
      drumX({ x: x - 15, y, z }, { r: 30, len: 14, sides: SEG.hexNut }, nickel),
      drumX({ x: x - 42, y, z }, { r: 18, len: 44, sides: SEG.disc }, gold),
      drumX({ x: x - 64.6, y, z }, { r: 11, len: 1.4, sides: SEG.post }, ptfe),
      drumX({ x: x - 65.6, y, z }, { r: 3.5, len: 1, sides: SEG.smallDisc }, gold),
    );
    for (let k = 0; k < 5; k++) {
      g.add(drumX({ x: x - 27 - k * 8, y, z }, { r: 20.5, len: 3, sides: SEG.disc }, gold));
    }
  }
}

/** The optical out: a square dark shell round its mouth. */
function opticalOut({ g, x, hole }: shieldCtxTypes.Shield): void {
  const y = -IO_EXTRA.optical.y,
    z = BOARD_Z + IO_EXTRA.optical.z;
  g.add(
    boxW({ x: [x - 18, x - 8], y: [y - 20, y + 20], z: [z - 20, z + 20] }, mat(0x1d_1e_22, { roughness: 0.5 })),
    boxW({ x: [x - 20, x - 16], y: [y - 12, y + 12], z: [z - 12, z + 12] }, hole),
  );
}

/** The USB-C: its rounded mouth sunk into the shell, the thin tongue down its middle. */
function usbC({ g, x, shell, hole }: shieldCtxTypes.Shield): void {
  const ly = IO_EXTRA.usbc.y,
    y = -ly,
    [u0, u1] = IO_EXTRA.usbc.z,
    Z = BOARD_Z;
  const body = { y0: ly - 20, y1: ly + 20, z0: Z + u0, z1: Z + u1, r: 20 };
  const mouth = { y0: ly - 13, y1: ly + 13, z0: Z + u0 + 8, z1: Z + u1 - 8, r: 13 };
  g.add(wallX(x - 16, x - 8, body, [mouth], shell));
  const tongue = mat(0x13_15_18, { roughness: 0.5 });
  g.add(
    boxW({ x: [x - 10, x - 8], y: [y - 16, y + 16], z: [Z + u0 + 4, Z + u1 - 4] }, hole),
    boxW({ x: [x - 14, x - 10], y: [y - 3.5, y + 3.5], z: [Z + u0 + 26, Z + u1 - 26] }, tongue),
  );
}

/** The Mainstream adds a BIOS flashback button; the Enthusiast a clear-CMOS button, two Wi-Fi antenna jacks, an optical out and a USB-C. */
export function shieldExtras(sh: shieldCtxTypes.Shield): void {
  const z = BOARD_Z + IO_Z.jack;
  if (sh.tier >= 2) {
    button(sh, { y: IO_EXTRA.bios, z }, 0x9a_a3_ae);
  }
  if (sh.tier >= 3) {
    button(sh, { y: IO_EXTRA.clr, z }, 0xc8_32_3c);
    wifiJacks(sh);
    opticalOut(sh);
    usbC(sh);
  }
}
