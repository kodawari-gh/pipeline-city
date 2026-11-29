// A GPU card as a memory-mapped device (docs/ACCEL.md "GPU"). Like a storage port, one fixed bus window per PCIe slot (pcie0..pcie3)
// whose clock domain is named after the slot; the game attaches a card (lanes, card memory, banks) when a GPU is installed there.
//
// The CPU copies a kernel and its data into the card-memory window with plain stores (no DMA, so the copy cost is visible), writes
// KERNEL and LANES, writes CMD = 1 and polls STATUS. A launch crosses the PCIe link: it starts GPU_HOP_TICKS after CMD, the kernel then
// runs one instruction per tick (a vld / vst that hits a bank conflict takes one tick per extra access), and Done shows GPU_HOP_TICKS
// after the kernel halts. The instruction semantics and the cycle rule are the reference interpreter's (src/sim/ref/gpuref.ts): this
// device steps that core, so it matches it by construction and the tests check the cycle counts against known runs.

import { GPU_BASE, GPU_HOP_TICKS, GPU_MEM, GPU_REG, GPU_STRIDE, GpuFaultCode, GpuStatus } from '@/core/sim/memmap';
import * as gpuSim from '.';
import * as gpuref from './isa/ref';
import * as portview from './portview';
import { must } from './must';
import type { Rate } from '@/core/sim/hw/clock';
import type { Device } from '@/core/sim/hw/device';

export type GpuView = portview.GpuView;

/** Instructions of the last launch a card remembers for its view (the die view replays them at its own pace). */
const GPU_TRACE_STEPS = 64;

export class GpuPort implements Device {
  readonly size = GPU_STRIDE;
  readonly base: number;
  /** Starts stopped; the game sets the rate from the installed card's (throttled) clock. */
  readonly clock: Rate = { mul: 0, div: 1 };

  private cfg: gpuSim.GpuConfig | null = null;
  private core: gpuSim.GpuEngine | null = null;
  private phase: portview.GpuPhase = 'idle';
  private wait = 0;
  private kernel = 0;
  private lanes = 0;
  private done = false;
  private error = false;
  private fault: number = GpuFaultCode.None;
  private lastCycles = 0;
  private trace: gpuref.GpuStep[] = [];
  /** Set while a launch is in flight, cleared by `takeActivity` (the game reads it for the thermal load). */
  active = false;
  /** Totals since power-on, for the stats and the tests. */
  launches = 0;
  kernelCycles = 0;
  /** The core's counters for the last launch (instructions, lane slots idle through divergence, cycles lost to conflicts). */
  lastStats = { instructions: 0, idleLaneSlots: 0, conflictCycles: 0 };

  constructor(
    readonly name: string,
    index: number,
  ) {
    this.base = GPU_BASE + index * GPU_STRIDE;
  }

  /** Put a card in the slot (or take it out with null). A different card is a fresh one; the same config leaves the state alone. */
  configure(cfg: gpuSim.GpuConfig | null): void {
    if (gpuSim.sameGpuConfig(cfg, this.cfg)) {
      return;
    }
    this.cfg = cfg;
    this.core = cfg ? gpuSim.createGpu(cfg) : null;
    this.reset();
  }

  /** Power-on reset: card memory is volatile and no launch is in flight. */
  reset(): void {
    this.core?.mem.fill(0);
    this.phase = 'idle';
    this.wait = 0;
    this.kernel = 0;
    this.lanes = 0;
    this.done = false;
    this.error = false;
    this.fault = GpuFaultCode.None;
    this.lastCycles = 0;
    this.trace = [];
    this.active = false;
  }

  /** The card seen from outside, or null without one. Copies, so the snapshot never aliases the core's arrays. */
  view(): GpuView | null {
    const { core, phase, trace, launches, error } = this;
    return core ? portview.gpuView(core, { phase, trace, launches, error }) : null;
  }

  get present(): boolean {
    return this.core !== null;
  }

  get isBusy(): boolean {
    return this.phase !== 'idle';
  }

  /** The card memory as words (the tests and the game's views read it; the CPU goes through the window). */
  get memory(): Uint32Array | null {
    return this.core?.mem ?? null;
  }

  takeActivity(): boolean {
    const a = this.active;
    this.active = this.phase !== 'idle';
    return a;
  }

  read(off: number): number {
    const { core } = this;
    if (off >= GPU_MEM) {
      const o = off - GPU_MEM;
      return core && o < core.mem.length * 4 ? (must(core.mem[o >>> 2], 'memory word') >>> (8 * (o & 3))) & 0xff : 0;
    }
    return (this.register(off & ~3) >>> (8 * (off & 3))) & 0xff;
  }

  private status(): number {
    return (
      (this.phase === 'idle' ? 0 : GpuStatus.Busy) |
      (this.error ? GpuStatus.Error : 0) |
      (this.core ? GpuStatus.Present : 0) |
      (this.done ? GpuStatus.Done : 0)
    );
  }

  /** The word a register reads as (0 off the map). */
  private register(reg: number): number {
    const words = new Map<number, number>([
      [GPU_REG.STATUS, this.status()],
      [GPU_REG.KERNEL, this.kernel],
      [GPU_REG.LANES, this.lanes],
      [GPU_REG.LANES_MAX, this.cfg?.lanes ?? 0],
      [GPU_REG.MEM_BYTES, this.cfg?.memBytes ?? 0],
      [GPU_REG.BANKS, this.cfg?.banks ?? 0],
      [GPU_REG.CYCLES, this.lastCycles],
      [GPU_REG.FAULT, this.fault],
    ]);
    return words.get(reg) ?? 0;
  }

  write(off: number, val: number): void {
    const { core } = this;
    if (off >= GPU_MEM) {
      const o = off - GPU_MEM;
      if (core && o < core.mem.length * 4) {
        const sh = 8 * (o & 3);
        const old = must(core.mem[o >>> 2], 'memory word');
        core.mem[o >>> 2] = ((old & ~(0xff << sh)) | ((val & 0xff) << sh)) >>> 0;
      }
      return;
    }
    const reg = off & ~3,
      sh = 8 * (off & 3);
    const put = (old: number): number => ((old & ~(0xff << sh)) | ((val & 0xff) << sh)) >>> 0;
    if (reg === GPU_REG.KERNEL) {
      this.kernel = put(this.kernel);
    } else if (reg === GPU_REG.LANES) {
      this.lanes = put(this.lanes);
    } else if (reg === GPU_REG.CMD && off === reg) {
      this.launch(val & 0xff); // fires on the low byte, after the other registers have landed
    }
  }

  private launch(cmd: number): void {
    const { core } = this;
    if (
      cmd !== 1 ||
      !core ||
      this.phase !== 'idle' ||
      this.kernel % 4 !== 0 ||
      this.kernel >= core.mem.length * 4 ||
      this.lanes > core.lanes
    ) {
      this.error = true;
      this.fault = GpuFaultCode.BadLaunch;
      return;
    }
    this.error = false;
    this.done = false;
    this.fault = GpuFaultCode.None;
    this.phase = 'in';
    this.wait = GPU_HOP_TICKS;
    this.trace = [];
    this.active = true;
    this.launches++;
  }

  tick(): void {
    const { core } = this;
    if (!core || this.phase === 'idle') {
      return;
    }
    if (this.phase === 'run') {
      this.runCore(core);
    } else if (--this.wait <= 0) {
      this.arrive(core);
    }
  }

  /** The end of a link crossing: the kernel starts, or the launch shows Done. */
  private arrive(core: gpuSim.GpuEngine): void {
    if (this.phase === 'in') {
      core.reset(this.kernel, this.lanes === 0 ? core.lanes : this.lanes);
      this.phase = 'run';
    } else {
      this.phase = 'idle';
      this.done = true;
    }
  }

  /** One instruction of the kernel; a halt or a fault starts the way back. */
  private runCore(core: gpuSim.GpuEngine): void {
    try {
      const issued = core.step();
      if (issued) {
        this.trace.push(issued);
        if (this.trace.length > GPU_TRACE_STEPS) {
          this.trace.shift();
        }
      }
    } catch (error) {
      if (!(error instanceof gpuref.GpuFault)) {
        throw error;
      }
      this.error = true;
      this.fault = GpuFaultCode.Kernel;
      this.finish(core);
      return;
    }
    if (core.halted) {
      this.finish(core);
    }
  }

  private finish(core: gpuSim.GpuEngine): void {
    this.lastCycles = core.cycles;
    this.kernelCycles += core.cycles;
    this.lastStats = {
      instructions: core.instructions,
      idleLaneSlots: core.idleLaneSlots,
      conflictCycles: core.conflictCycles,
    };
    this.phase = 'out';
    this.wait = GPU_HOP_TICKS;
  }
}
