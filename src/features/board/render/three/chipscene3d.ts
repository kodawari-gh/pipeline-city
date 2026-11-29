// A machine's chips, read from its snapshot (chips3d.ts): the CPU, the cards, the TPM module and the network chips.
import type { Snapshot } from '@/worker/protocol';
import { getSpec } from '@/features/board/sim/specs';
import type * as specsTypes from '@/features/board/sim/specs';
import { cardOrigin, headerRect, tpmHeader } from '@/core/render/accelart';
import type { GpuCardScene } from '@/features/gpu/render/gpuview';
import type { NpuScene } from '@/features/npu/render/npuview';
import type { TpmScene } from '@/features/tpm/render/tpmview';
import type { NicScene } from '@/features/network/render/nic/nicview';
import { BOARD_NIC, boardLook } from '@/features/network/render/nic/nicplan';
import { BOARD_BAND } from '@/features/network/render/nic/niclayout';
import { LAYOUT_TIER } from '../layout/layout';

export interface ChipScene {
  cpu: specsTypes.CpuSpec | null;
  gpus: GpuCardScene[];
  npus: NpuScene[];
  mods: TpmScene[];
  nics: NicScene[];
}

const idx = (slot: string): number => Number(/\d+$/u.exec(slot)?.[0] ?? 0);

function addDevice(out: ChipScene, d: Snapshot['devices'][number]): void {
  const spec = getSpec(d.spec);
  if (spec?.kind === 'cpu') {
    out.cpu = spec;
  } else if (spec?.kind === 'gpu' || spec?.kind === 'npu') {
    const { visual } = spec;
    const list = spec.kind === 'gpu' ? out.gpus : out.npus;
    list.push({ slot: d.slot, visual, origin: cardOrigin(idx(d.slot), visual) });
  } else if (spec?.kind === 'tpm') {
    const hdr = tpmHeader(LAYOUT_TIER);
    if (hdr) {
      out.mods.push({ slot: d.slot, visual: spec.visual, hdr: headerRect(hdr) });
    }
  } else if (spec?.kind === 'nic') {
    out.nics.push({ slot: d.slot, visual: spec.visual, index: idx(d.slot) });
  }
}

export function chipScene(s: Snapshot | null): ChipScene {
  const out: ChipScene = { cpu: null, gpus: [], npus: [], mods: [], nics: [] };
  for (const d of s?.devices ?? []) {
    addDevice(out, d);
  }
  // (the Ethernet chip on the motherboard is one more die, in a band of its own past the slots': its parts' ids start with `board`)
  const mbps = s?.board.features.ethernetMbps ?? 0;
  if (mbps > 0) {
    out.nics.push({ slot: BOARD_NIC, visual: boardLook(mbps), index: BOARD_BAND });
  }
  return out;
}
