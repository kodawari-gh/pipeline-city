// The small parts of the board model (boardmodel3d.ts): the controllers, the Ethernet chip, the crystals (metal cans), the header bodies and the
// solids.
import type * as threeTypes from 'three';
import { headerRect } from '@/core/render/accelart';
import { mat } from '@/core/render/three/materials';
import { BOARD_Z } from '@/features/room/render/three/roomplan';
import { GEO } from '../../layout/layout';
import type * as phychip3dTypes from '../phychip3d';
import { CHIP_H, buildSolids } from '../solids3d';
import type { BoardCtx } from './ctx';
import { addPhy } from './phy';

/** Adds the small parts and gives the Ethernet chip (null on a board with none). */
export function addSmall(c: BoardCtx, ethernetMbps: number): phychip3dTypes.PhyChip | null {
  const { g, small, sk, solids, filled, slot, chip, up } = c,
    can = mat(0xb9_ba_bf, { metalness: 0.8, roughness: 0.3 });
  for (const r of [GEO.pwm, GEO.dpwm, GEO.bios, GEO.sio, GEO.codec, GEO.hub]) {
    up({ parent: small, r, z0: BOARD_Z, z1: BOARD_Z + CHIP_H, side: chip, bevel: 8 });
  }
  const phy = addPhy(c, ethernetMbps);
  for (const r of [GEO.xtalCpu, GEO.xtalPch]) {
    up({ parent: small, r, z0: BOARD_Z, z1: BOARD_Z + 60, side: can, bevel: 12 });
  }
  for (const h of GEO.hdrs) {
    up({ parent: small, r: headerRect(h), z0: BOARD_Z, z1: BOARD_Z + 140, side: slot });
  }
  small.add(buildSolids(solids, !filled.has('cpu0'), sk.capSleeve));
  g.add(small);
  return phy;
}

/** The CPU socket's gold contacts alone. */
export function socketContacts({ solids, sk }: BoardCtx): threeTypes.Group {
  const pins = solids.filter((x) => x.kind === 'lga');
  return buildSolids(pins, true, sk.capSleeve);
}
