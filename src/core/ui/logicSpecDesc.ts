// The tooltip and picker descriptions of a device spec (logic.ts).

import { BANDWIDTH_NERD, specs } from './logicDeps';
import type * as regions from './regions';

/** A card's PCIe power in a spec line: slot power only, or its lead count. */
const leadText = (n: number): string => (n === 0 ? 'slot power only' : `${n} PCIe power lead${n === 1 ? '' : 's'}`);

// ---- descriptions for tooltip / picker ----

const PLAIN_KIND: Record<specs.DeviceKind, string> = {
  cpu: 'The brain. It runs each request one instruction at a time. Better ones overlap work and run faster.',
  ram: 'Short-term memory. Faster memory hurts less when the processor has to wait for data.',
  cooler:
    'Mounts on the CPU and pulls heat off it so it can run fast without slowing down or breaking. A heatsink cools a little by itself; the fans clipped on it cool it much more.',
  radiator:
    'Where a liquid loop gets rid of its heat. It bolts along the front or the top of the case, and the fans on that side push air through it. A bigger radiator cools the processor more; with no fans it gives only half of it.',
  fan: 'Moves air. On a case mount it brings cool air in or pushes hot air out; on a heatsink or a radiator it blows through the fins. It fits only a spot of its own size, and spins only while its cable is plugged.',
  psu: 'Feeds the whole machine. If parts want more power than it has, everything slows or shuts off.',
  display: 'Shows what the machine is doing. A request is done when its output has appeared here.',
  'vrm-sink': 'Fins that cool the voltage regulators next to the processor, so they do not throttle the power.',
  'ram-sink':
    'Fins that cool the memory regulator beside the RAM slots, so memory can run faster without overheating the supply.',
  storage: 'Keeps data between power-ups. Faster drives load the operating system and its jobs sooner.',
  gpu: 'A graphics card: many small lanes that run the same instructions on different data. Jobs that suit it (batches, filters, fractals) run much faster on it, but the processor has to copy the work over and back, and it draws a lot of power.',
  npu: 'An AI card that multiplies matrices in hardware. Inference jobs run far faster on it than on the processor or even a graphics card.',
  tpm: 'A secure module on the board header that measures and signs what the machine runs. Secure jobs need one; while one runs, memory is a little slower.',
  nic: 'A network card for an expansion slot. Plug the ethernet cable into its jack to reach the router: its speed replaces the speed of the board jack. Fast cards run hot.',
};

type Engine = specs.CpuSpec['engine'];
type PipeEngine = Exclude<Engine, { kind: 'ref' }>;

/** The architecture of a CPU's engine, in words. */
function archText(e: PipeEngine): string {
  if (e.kind === 'unpipelined') {
    return 'unpipelined';
  }
  if (e.kind === 'inorder') {
    return `5-stage, ${e.forwarding === false ? 'no forwarding' : 'forwarding'}`;
  }
  if (e.kind === 'inorder2') {
    return `2-wide in-order, ${e.forwarding === false ? 'no forwarding' : 'forwarding'}`;
  }
  return `${e.width ?? 2}-wide out of order, ROB ${e.robSize ?? 8}`;
}

/** The caches of a CPU's engine, in words. */
function cacheTexts(e: PipeEngine): string[] {
  const out: string[] = [];
  if ((e.cacheLines ?? 0) !== 0) {
    out.push(`${e.cacheLines}-line data cache${e.ways !== undefined && e.ways > 1 ? `, ${e.ways}-way` : ''}`);
  }
  if ((e.icacheLines ?? 0) !== 0) {
    out.push(`${e.icacheLines}-line instruction cache`);
  }
  if ((e.l2Lines ?? 0) !== 0) {
    out.push(`${e.l2Lines}-line L2`);
  }
  return out;
}

/** What a CPU's engine has, in words (every architecture and every optional part). */
export function cpuFeatures(e: Engine): string[] {
  if (e.kind === 'ref') {
    return ['reference interpreter'];
  }
  const out = [archText(e), ...cacheTexts(e)];
  if (e.predBits === 2 || ((e.predEntries ?? 0) !== 0 && e.predEntries !== 64)) {
    out.push(`${e.predBits === 2 ? '2-bit' : '1-bit'} predictor, ${e.predEntries ?? 64} entries`);
  }
  return out;
}

/** What a CPU's branch of the tech tree leans on (any other branch is the wide one). */
const BRANCH_LEAN: Partial<Record<string, string>> = {
  frontend: 'on the front end (branchy code)',
  memory: 'on memory (big data)',
  multicore: 'on cores (several programs at once)',
};

export function describeSpec(spec: specs.DeviceSpec): regions.Description {
  const bits: string[] = [
    `tier ${spec.tier}`,
    ...computeBits(spec),
    ...cardBits(spec),
    ...hardwareBits(spec),
    ...commonBits(spec),
  ];
  return {
    title: spec.name,
    plain: PLAIN_KIND[spec.kind],
    nerd: bits.join(' | ') + (spec.kind === 'nic' ? ` | ${BANDWIDTH_NERD}` : ''),
  };
}

/** Nerd bits of a processor or a memory stick. */
function computeBits(spec: specs.DeviceSpec): string[] {
  const bits: string[] = [];
  if (spec.kind === 'cpu') {
    bits.push(
      ...cpuFeatures(spec.engine),
      spec.mmu ? `MMU, ${spec.mmu.tlb}-entry TLB (virtual memory)` : 'no MMU: physical memory only',
    );
    if (spec.branch) {
      bits.push(`leans ${BRANCH_LEAN[spec.branch] ?? 'wide (everything)'}`);
    }
  }
  if (spec.kind === 'ram') {
    bits.push(
      `${spec.sizeBytes / 1024}K`,
      `latency ${spec.latency}`,
      `${spec.banks} banks`,
      ...(spec.ecc === true ? ['ECC: fixes flipped bits, a TPM needs it'] : []),
    );
  }
  return bits;
}

/** Nerd bits of a power supply, drive, cooler, fan or network card. */
function hardwareBits(spec: specs.DeviceSpec): string[] {
  const bits: string[] = [];
  if (spec.kind === 'psu') {
    bits.push(`${spec.watts} W`, `${spec.pcieLeads} PCIe lead${spec.pcieLeads === 1 ? '' : 's'}`);
  }
  if (spec.kind === 'storage') {
    bits.push(
      `${spec.capacityBytes / 1024}K`,
      spec.slot === 'm2' ? 'M.2' : 'SATA',
      `seek ${spec.latencyTicks} ticks, block ${spec.blockTicks}`,
    );
  }
  if (spec.kind === 'cooler') {
    bits.push(`${spec.coolingPerC} W/C`);
  }
  if (spec.kind === 'fan') {
    bits.push(`${spec.size} mm`, `airflow ${spec.airflow}x`);
  }
  if (spec.kind === 'nic') {
    bits.push(`${spec.mbps} Mbit/s`, `throttle ${spec.thermal.throttleC} C, unstable ${spec.thermal.unstableC} C`);
  }
  return bits;
}

/** Nerd bits of an add-in card: graphics, AI or secure module. */
function cardBits(spec: specs.DeviceSpec): string[] {
  const bits: string[] = [];
  if (spec.kind === 'gpu' && spec.gpu) {
    bits.push(
      `${spec.gpu.lanes} lanes`,
      `${spec.gpu.memBytes / 1024}K card memory in ${spec.gpu.banks} bank${spec.gpu.banks === 1 ? '' : 's'}`,
      leadText(specs.cardLeads(spec)),
    );
  }
  if (spec.kind === 'npu' && spec.npu) {
    bits.push(
      `${spec.npu.grid}x${spec.npu.grid} cells`,
      `${spec.npu.memBytes / 1024}K card memory`,
      leadText(specs.cardLeads(spec)),
    );
  }
  if (spec.kind === 'tpm' && spec.tpm) {
    bits.push(
      `measures at ${spec.tpm.measureTicks} ticks per word`,
      `attests in ${spec.tpm.attestTicks} ticks`,
      `+${spec.tpm.surcharge} cycles per memory access while protected`,
    );
  }
  return bits;
}

/** Nerd bits any part may carry: clock range, power draw and thermal limits. */
function commonBits(spec: specs.DeviceSpec): string[] {
  const bits: string[] = [];
  if (spec.clock) {
    bits.push(`clock ${spec.clock.min}-${spec.clock.max} (base ${spec.clock.base})`);
  }
  if (spec.kind !== 'psu') {
    bits.push(`${spec.idleW}-${spec.loadW} W`);
  }
  if (spec.kind === 'cpu' || spec.kind === 'ram' || spec.kind === 'display') {
    bits.push(`throttle ${spec.thermal.throttleC} C, unstable ${spec.thermal.unstableC} C`);
  }
  return bits;
}

export const SLOT_PLAIN: Record<string, string> = {
  cpu: 'processor socket: drag a processor here',
  dimm: 'memory slot: drag a RAM stick here',
  atx: 'power supply bay: drag a power supply here',
  'atx-plus': 'power supply bay (ATX+): drag a big power supply here',
  cooler: 'cooler mount: mounts on the CPU',
  display: 'monitor port: drag a monitor here',
  pcie: 'expansion slot (PCIe): drag a card here',
  sata: 'drive bay (SATA): drag a drive here',
  m2: 'M.2 slot (fast NVMe drives): drag a drive here',
  usb: 'USB port',
  'vrm-sink': 'VRM heatsink slot: bolts onto the voltage regulators (drag a heatsink here)',
  'ram-sink': 'Memory VRM heatsink slot: bolts onto the memory regulator (drag a RAM heatsink here)',
  radiator:
    "radiator side: a liquid cooler's radiator bolts along the front or the top of the case, over all the fans there (drag a radiator here)",
};
