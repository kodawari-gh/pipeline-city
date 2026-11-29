// The connectors behind the rear I/O shield and their cover (boardhw3d.ts).
import type * as threeTypes from 'three';
import { BOARD_Z } from '@/features/room/render/three/roomplan';
import { wallShell } from './barrel';
import { ioCtx } from './coverCtx';
import { addPins, housing } from './coverStacks';
import { mouldedCover } from './coverTop';
import type { IoFeatures } from './ports';
import { ioShells, ioStacks } from './shells';

const BARE_FEATURES: IoFeatures = { ethernetMbps: 0, usbPorts: 1, displayPorts: 1 };

/**
 * The rear I/O inside the case, by the skin; glow is the armoured cover's lit line (it follows the fans), null on the others. Every port the
 * shield opens has its connector's shell running through the rear wall to the opening (`ioShells`). On the Starter the connectors stand bare:
 * stacked housings in stamped steel (the audio block in black plastic) with their spring tabs, the seam between stacked ports, the solder legs
 * and, at the back, the plastic insert and the pins bent down into the board. The better boards hide them under a moulded cover (the Basic's
 * legacy stacks rise through its top); the Enthusiast's Wi-Fi jacks above it run their leads down into it.
 */
export function ioCover(feat: IoFeatures = BARE_FEATURES): {
  root: threeTypes.Group;
  glow: threeTypes.MeshStandardMaterial | null;
} {
  const c = ioCtx();
  const shells = ioShells(feat, c.tier),
    stacks = ioStacks(shells.filter((s) => s.m !== 'gold'));
  const bare = c.sk.ioCover === 'bare',
    into = bare ? c.x0 + 8 : c.x0 + 6;
  // the shells through the wall, from the shield's back to the housing (or the cover) inside; the RJ45's a hollow sleeve round the jack's
  // insert, its mouth running deep inside (casedetail3d's `ioShield`)
  for (const s of shells) {
    if (s.m !== 'gold') {
      c.io.add(wallShell(c, s, into));
    }
  }
  let glow: threeTypes.MeshStandardMaterial | null = null;
  if (bare) {
    for (const st of stacks) {
      housing(c, st, BOARD_Z);
    }
  } else {
    glow = mouldedCover(c, shells, stacks);
  }
  addPins(c);
  return { root: c.io, glow };
}
