// The sockets of the board model (boardmodel3d.ts): the CPU socket (its pins are solids), the memory sockets, the PCIe slots, the M.2 connectors
// with their standoffs.
import { BOARD_Z } from '@/features/room/render/three/roomplan';
import { GEO, M2_SLOTS, PCIE_RAILS, PKG, SOCKET_E } from '../../layout/layout';
import { m2Socket } from '../../layout/pins';
import { hexNum } from '../../skins';
import { m2Standoff } from '../parts3d';
import { dimmSlot } from '../ram3d';
import { grow } from './common';
import type { BoardCtx } from './ctx';
import { pcieSlot } from './slot';

export function addSockets({ g, sk, sockets, filled, slot, socket, chip, up }: BoardCtx): void {
  sockets.set('cpu0', up({ parent: g, r: grow(PKG, SOCKET_E), z0: BOARD_Z, z1: BOARD_Z + 70, side: socket }));
  for (const [i, d] of GEO.dimm.entries()) {
    const s = dimmSlot(d.rect, !filled.has(`dimm${i}`), { tone: hexNum(sk.slot), latch: hexNum(sk.latch) });
    s.latches.userData['dimm'] = `dimm${i}`;
    g.add(s.housing, s.latches);
    sockets.set(`dimm${i}`, s.housing);
  }
  for (const [i, r] of PCIE_RAILS.entries()) {
    const s = pcieSlot(r, slot);
    g.add(s);
    sockets.set(`pcie${i}`, s);
  }
  for (const [i, m] of M2_SLOTS.entries()) {
    sockets.set(`m2${i}`, up({ parent: g, r: m2Socket(m), z0: BOARD_Z, z1: BOARD_Z + 70, side: chip, bevel: 6 }));
    g.add(m2Standoff(m));
  }
}
