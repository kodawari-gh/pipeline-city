// What a GPU card's device (port.ts) shows from the outside: the shape of `GpuView` and how one is copied out of the core.

import { GPU_CODE, GPU_FRAME } from '@/core/sim/memmap';
import type * as gpuSim from '.';
import type * as gpuref from './isa/ref';

export type GpuPhase = 'idle' | 'in' | 'run' | 'out';

/** What a card shows from the outside: its shape, where the launch is, and the last instructions it ran (docs/ACCEL.md "Art as built"). */
export interface GpuView {
  lanes: number;
  banks: number;
  memBytes: number;
  phase: GpuPhase;
  /** Execution mask now (bit n = lane n). */
  mask: number;
  /** The mask stack, oldest first. */
  stack: number[];
  pc: number;
  /** Vector registers `regs[r][lane]` as of now; empty before the first launch of this power-on. */
  regs: number[][];
  /** The last instructions run, oldest first (at most GPU_TRACE_STEPS), kept after the launch ends. */
  trace: gpuref.GpuStep[];
  launches: number;
  /** Counters of the current / last launch. */
  stats: { instructions: number; idleLaneSlots: number; conflictCycles: number; cycles: number };
  /** SMs and their warps (the unpipelined unit: one of each). */
  sms?: gpuSim.GpuSmView[];
  /** Set when the last launch ended in a fault. */
  error: boolean;
  /** What a display on this card's port shows: the output region of card memory (`GPU_FRAME`), as words; empty before the first launch of this power-on. */
  frame: number[];
  /** The kernel in card memory (words from address 0, up to the last one that is not zero), as a launch finds it; empty until the card has had one copied in. */
  code?: number[];
  /** The caches and the lines they hold (a card with an L1 / L2 only). */
  caches?: gpuSim.GpuCacheView[];
  /** A map of card memory: for every `GPU_FILL_WORDS` words, how many are not zero. */
  fill?: number[];
}

/** Words of card memory one entry of `GpuView.fill` covers. */
const GPU_FILL_WORDS = 4;

/** How full card memory is, block by block: the words that are not zero in each `GPU_FILL_WORDS`. */
function fillMap(mem: Uint32Array): number[] {
  const out = Array.from({ length: Math.ceil(mem.length / GPU_FILL_WORDS) }, () => 0);
  for (const [k, word] of mem.entries()) {
    if (word !== 0) {
      const block = Math.trunc(k / GPU_FILL_WORDS);
      out[block] = (out[block] ?? 0) + 1;
    }
  }
  return out;
}

/** The words of the kernel in card memory: the code area up to its last word that is not zero. */
function kernelWords(mem: Uint32Array): number[] {
  let n = Math.min(GPU_CODE.words, mem.length);
  while (n > 0 && mem[n - 1] === 0) {
    n--;
  }
  return [...mem.subarray(0, n)];
}

function smViews(core: gpuSim.GpuEngine): gpuSim.GpuSmView[] {
  return (
    core.smViews?.() ?? [
      { warps: [{ pc: core.pc, mask: core.mask, stack: [...core.stack], state: core.halted ? 'done' : 'ready' }] },
    ]
  );
}

/** What the device knows and the core does not. */
type DeviceState = Pick<GpuView, 'phase' | 'trace' | 'launches' | 'error'>;

/** The card's view. Copies, so the snapshot never aliases the core's arrays. */
export function gpuView(core: gpuSim.GpuEngine, { phase, trace, launches, error }: DeviceState): GpuView {
  const launched = launches > 0;
  const frameAt = GPU_FRAME.at >>> 2;
  return {
    lanes: core.lanes,
    banks: core.banks,
    memBytes: core.mem.length * 4,
    phase,
    mask: core.mask,
    stack: [...core.stack],
    pc: core.pc,
    regs: launched ? core.regs.map((r) => [...r]) : [],
    trace: trace.map((s) => ({ ...s, banks: s.banks && [...s.banks] })),
    launches,
    stats: {
      instructions: core.instructions,
      idleLaneSlots: core.idleLaneSlots,
      conflictCycles: core.conflictCycles,
      cycles: core.cycles,
    },
    sms: smViews(core),
    error,
    code: kernelWords(core.mem),
    ...(core.cacheViews ? { caches: core.cacheViews() } : {}),
    fill: fillMap(core.mem),
    frame: launched ? [...core.mem.subarray(frameAt, frameAt + GPU_FRAME.words)] : [],
  };
}
