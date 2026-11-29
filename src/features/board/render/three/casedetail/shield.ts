// The rear I/O shield (casedetail3d.ts): the plate that comes with the board.
import type { Group } from 'three';
import type { BoardFeatures } from '@/features/board/sim/specs';
import { IO_PORTS } from '../../layout/boardlayout';
import { fitted } from '../boardhw3d';
import type * as rj45jack3dTypes from '../rj45jack3d';
import { newShield } from './shieldCtx';
import { shieldExtras } from './shieldExtras';
import { finishShield } from './shieldFinish';
import { drawPort } from './shieldPorts';

/**
 * The board's I/O shield on the outside of the rear wall (the plate that comes with the board), with the ports the board has where their plugs
 * go in (`room3d/` and `machine3d.ts` aim the LAN lead, the video cable and a key at these). By the board's tier (skins.ts): a loose stamped
 * steel shield on the Starter and Basic (bare steel, a folded rim, an embossed rim round each opening, EMI fingers over the USB and LAN mouths);
 * an integrated black shield on the better boards, its labels printed in white. The ports as real ones: the audio jacks in their colour rings,
 * the RJ45 with its latch notch, contacts and two lights, HDMI and DP in their keyed shells, USB-A with the tongue's colour by generation. The
 * Mainstream adds a BIOS flashback button; the Enthusiast a clear-CMOS button, a USB-C, an optical out and two Wi-Fi antenna jacks (look only).
 * `lan`: the RJ45 jack's two lights (out: the network lights them, `network/render/jackleds.ts`); null where the board has no jack.
 */
export function ioShield(feat: BoardFeatures, tier: number): { root: Group; lan: rj45jack3dTypes.JackLamps | null } {
  const sh = newShield(feat, tier);
  let lan: rj45jack3dTypes.JackLamps | null = null;
  for (const p of IO_PORTS.filter((o) => fitted(o, feat))) {
    lan = drawPort(sh, p) ?? lan;
  }
  finishShield(sh);
  shieldExtras(sh);
  return { root: sh.g, lan };
}
