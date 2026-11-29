// The fittings of the board model (boardmodel3d.ts): the rear I/O with its shield, the chipset, the power sockets, the coin cell and the SATA ports.
import { tag } from '@/core/render/three/pick';
import { GEO } from '../../layout/layout';
import { ioCover } from '../boardhw3d';
import type * as boardhw3dTypes from '../boardhw3d';
import { ioShield } from '../casedetail3d';
import { light } from '../fans3d';
import { chipset, coinCell } from '../parts3d';
import { atxSocket, epsSocket, sataPort } from '../sockets3d';
import type { BoardCtx } from './ctx';

/** The rear I/O: the connectors and their cover, and the shield fitted over their mouths (the case's rear wall between). */
export function addIo({ g, tier, lights }: BoardCtx, feat: boardhw3dTypes.IoFeatures): ReturnType<typeof ioShield> {
  const io = ioCover(feat),
    shield = ioShield(feat, tier);
  g.add(io.root, shield.root);
  if (io.glow) {
    lights.push(light(io.glow));
  }
  return shield;
}

export function addFittings({ g, tier, lights, up }: BoardCtx): void {
  const pch = chipset(GEO.chip, tier, up);
  g.add(
    tag(pch.root, 'chipset'),
    tag(atxSocket(GEO.atx), 'atx'),
    tag(epsSocket(GEO.cpw), 'cpw'),
    tag(coinCell(GEO.bat), 'bat'),
  );
  if (pch.glow) {
    lights.push(light(pch.glow));
  }
  for (const r of GEO.sata) {
    g.add(sataPort(r));
  }
}
