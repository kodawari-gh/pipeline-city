// Words for the parts of the NIC card the board draws when the camera is close (docs/render/net.md "Inside the NIC and the router", render/nic/niclayout.ts; the Ethernet chip on the motherboard is
// the same die, `board.nic-<part>`: its controller and its blocks only): the bodies of the card
// (the jack, the gold fingers, the controller, the crystal, the flash, the regulator, the sticker) and the blocks of the controller's die. An id is the PCIe slot and the part:
// `pcie2.nic-mac`. Pure. It imports nothing from logic.ts (logic.ts imports netdesc.ts, which calls this).

import * as boardSpecs from '../../board/sim/specs';
import type { Snapshot } from '@/worker/game/game';
import type { Description } from '@/core/ui/regions';
import { BOARD_NIC } from '../render/nic/nicplan';
import { describeNicKind, nicName, nicPlanOf } from './nicdescParts';

const ID = /^(?<slot>pcie\d+|board)\.nic-(?<kind>[a-z]+)$/u;
const KINDS = new Set([
  'ctl',
  'jack',
  'edge',
  'label',
  'phy',
  'mac',
  'stats',
  'rxq',
  'txq',
  'dma',
  'pcie',
  'nvm',
  'xtal',
  'vreg',
  'temp',
]);
/** The parts of the Ethernet chip on the motherboard (`board.nic-mac`): its package and the blocks of its die. It has no jack, flash, crystal or regulator of its own here, and no heat sensor. */
const BOARD_KINDS = new Set(['ctl', 'phy', 'mac', 'stats', 'rxq', 'txq', 'dma', 'pcie']);

/** The slot and the part of an id, or null when the id is not one of ours. */
function parseNicId(id: string): { slot: string; kind: string; onboard: boolean } | null {
  const m = ID.exec(id),
    slot = m?.[1],
    kind = m?.[2];
  if (slot === undefined || kind === undefined) {
    return null;
  }
  const onboard = slot === BOARD_NIC;
  return (onboard ? BOARD_KINDS : KINDS).has(kind) ? { slot, kind, onboard } : null;
}

/** Is this one of the NIC card's part ids (or one of the motherboard's Ethernet chip)? */
export const isNicId = (id: string): boolean => parseNicId(id) !== null;

/** The NIC card in header slot `slot`, if one is there. */
function cardIn(s: Snapshot | null | undefined, slot: string): Snapshot['devices'][number] | undefined {
  return s?.devices.find((d) => d.slot === slot && d.kind === 'nic');
}

/** Is the cable in this port? */
function cableIn(n: Snapshot['net'] | undefined, onboard: boolean, deviceId: string | undefined): boolean {
  if (onboard) {
    return n?.port.kind === 'board';
  }
  return deviceId !== undefined && n?.port.kind === 'nic' && n.port.deviceId === deviceId;
}

/** Description of a NIC part by its id, or null when the id is not one of ours. */
export function describeNicId(id: string, s?: Snapshot | null): Description | null {
  const parsed = parseNicId(id);
  if (parsed === null) {
    return null;
  }
  const { slot, kind, onboard } = parsed;
  const dev = onboard ? undefined : cardIn(s, slot);
  const found = dev ? boardSpecs.getSpec(dev.spec) : undefined,
    spec = found?.kind === 'nic' ? found : undefined,
    mbps = onboard ? (s?.board.features.ethernetMbps ?? 0) : 0;
  const plan = nicPlanOf(onboard, mbps, spec),
    n = s?.net;
  const here = cableIn(n, onboard, dev?.id);
  const name = nicName(onboard, spec),
    chip = plan ? `${plan.chip}, ${plan.std}` : 'network chip';
  // (the sim has one NIC device: its buffers and counters are this port's while the cable is in it)
  const nic = here ? n?.stack.nic : undefined;
  return describeNicKind(kind, { onboard, name, chip, dev, plan, s, n, here, nic, spec, mbps });
}
