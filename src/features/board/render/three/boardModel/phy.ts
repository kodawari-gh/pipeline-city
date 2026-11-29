// The Ethernet chip of the board model (boardmodel3d.ts): the package, and under its mould the die with the floorplan (the live layer runs on it:
// `Chips3D`).
import { FINISH } from '@/core/render/three/artlod';
import { nicDie } from '@/features/network/render/nic/nicart';
import { BOARD_BAND, nicGeo } from '@/features/network/render/nic/niclayout';
import { BOARD_NIC, boardLook } from '@/features/network/render/nic/nicplan';
import { GEO } from '../../layout/layout';
import { LV_DIE } from '../artset3d';
import { phyChip } from '../phychip3d';
import type * as phychip3dTypes from '../phychip3d';
import type { BoardCtx } from './ctx';

export function addPhy({ T, art, small }: BoardCtx, ethernetMbps: number): phychip3dTypes.PhyChip | null {
  if (!GEO.phy) {
    return null;
  }
  const look = boardLook(ethernetMbps),
    geo = nicGeo(look, BOARD_BAND),
    baked = art.baker(() => nicDie(T, look, BOARD_BAND));
  const phy = phyChip(GEO.phy, {
    look,
    id: `${BOARD_NIC}.nic-ctl`,
    plan: geo.die,
    floor: (frame, S) => ({
      root: art.surface(frame, baked.bake, geo.die, 1 / S, LV_DIE, FINISH.die).root,
      z: 3 / S,
    }),
  });
  small.add(phy.root);
  return phy;
}
