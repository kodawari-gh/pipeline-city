// An NPU card as a memory-mapped device (docs/ACCEL.md "NPU"): a fixed-function systolic matrix unit, not a second programmable ISA.
// The CPU builds a list of 4-word descriptors (src/sim/isa/memmap.ts `NpuOp`) in card memory next to the weights and activations,
// writes DESC and COUNT, then CMD = 1, and polls STATUS, exactly as for the GPU. Like the GPU port it sits in a PCIe slot (npu0..npu3
// follow pcie0..pcie3), crosses the link in GPU_HOP_TICKS each way, and is stepped one descriptor at a time with a cost in ticks.
//
// Cost of a descriptor, K = the grid size (a bigger grid finishes a matrix product in fewer descriptors but pays the same setup):
//   Load, Store   1 + K        (one row of K words a tick)
//   Matmul, Macc  2 + 3 K      (setup, K ticks to fill the array, K rows out, K to drain)
//   Bias          1 + K
//   Relu          2
//   Layer         T x T output tiles, each T products at 2 + 3 K and a 2 + K bias / relu / store, T = n / K (what the tile ops above would cost)
import { GpuStatus, NPU_BASE, NPU_DESC_WORDS, NPU_MEM, NPU_REG, NPU_STRIDE } from '@/core/sim/memmap';
import type { Rate } from '@/core/sim/hw/clock';
import type { Device } from '@/core/sim/hw/device';
import { NpuCore } from './npucore';
import type * as npucore from './npucore';
import { NpuFaultError } from './npufault';
import { NpuLaunch } from './npulaunch';
import { descriptorList, fillMap } from './npusnap';
import type * as npusnap from './npusnap';

export { NpuCore } from './npucore';
export { NPU_CELL_WORDS, NPU_LIST_SHOWN, NPU_LOG } from './npusnap';
export type { NpuStep, NpuView } from './npusnap';

/** `old` with the byte `sh` bits up replaced by `val`. */
const putByte = (old: number, sh: number, val: number): number => ((old & ~(0xff << sh)) | ((val & 0xff) << sh)) >>> 0;

export class NpuPort implements Device {
  readonly size = NPU_STRIDE;
  readonly base: number;
  readonly clock: Rate = { mul: 0, div: 1 };

  private cfg: npucore.NpuConfig | null = null;
  private core: NpuCore | null = null;
  private readonly flight = new NpuLaunch();
  private descAt = 0;
  private count = 0;
  private hostWrites = 0;
  private hostReads = 0;
  private lastWrite = -1;
  private lastRead = -1;
  /** Set while a run is in flight, cleared by `takeActivity`. */
  active = false;

  constructor(
    readonly name: string,
    index: number,
  ) {
    this.base = NPU_BASE + index * NPU_STRIDE;
  }

  get launches(): number {
    return this.flight.launches;
  }

  get descriptors(): number {
    return this.flight.descriptors;
  }

  configure(cfg: npucore.NpuConfig | null): void {
    const old = this.cfg;
    const same = cfg !== null && old !== null && cfg.grid === old.grid && cfg.memBytes === old.memBytes;
    if (same || (cfg === null && old === null)) {
      return;
    }
    this.cfg = cfg;
    this.core = cfg ? new NpuCore(cfg) : null;
    this.reset();
  }

  /** Power-on reset: card memory is volatile and nothing is in flight. */
  reset(): void {
    this.core?.mem.fill(0);
    this.core?.reset();
    this.flight.reset();
    this.descAt = 0;
    this.count = 0;
    this.active = false;
    this.hostWrites = 0;
    this.hostReads = 0;
    this.lastWrite = -1;
    this.lastRead = -1;
  }

  /** The card as the board view draws it, or null without a card. */
  view(): npusnap.NpuView | null {
    const { core, cfg, descAt, count } = this;
    if (!core || !cfg) {
      return null;
    }
    return {
      ...this.flight.view(),
      grid: cfg.grid,
      memBytes: cfg.memBytes,
      descAt,
      count,
      list: descriptorList(core, descAt, count),
      fill: fillMap(core.mem),
      hostWrites: this.hostWrites,
      hostReads: this.hostReads,
      lastWrite: this.lastWrite,
      lastRead: this.lastRead,
      tiles: [...core.loaded],
      acc: core.accNow(),
    };
  }

  get present(): boolean {
    return this.core !== null;
  }

  get isBusy(): boolean {
    return this.flight.phase !== 'idle';
  }

  get memory(): Uint32Array | null {
    return this.core?.mem ?? null;
  }

  takeActivity(): boolean {
    const a = this.active;
    this.active = this.isBusy;
    return a;
  }

  read(off: number): number {
    if (off >= NPU_MEM) {
      return this.readMem(off - NPU_MEM);
    }
    return (this.register(off & ~3) >>> (8 * (off & 3))) & 0xff;
  }

  /** The byte at `o` of card memory, as the CPU reads it through the window. */
  private readMem(o: number): number {
    const { core } = this;
    if (!core || o >= core.mem.length * 4) {
      return 0;
    }
    if ((o & 3) === 0) {
      this.hostReads++;
      this.lastRead = o;
    }
    return ((core.mem[o >>> 2] ?? 0) >>> (8 * (o & 3))) & 0xff;
  }

  /** The word of the register at offset `reg`. */
  private register(reg: number): number {
    switch (reg) {
      case NPU_REG.STATUS: {
        return this.status();
      }
      case NPU_REG.DESC: {
        return this.descAt;
      }
      case NPU_REG.COUNT: {
        return this.count;
      }
      case NPU_REG.GRID: {
        return this.cfg?.grid ?? 0;
      }
      case NPU_REG.MEM_BYTES: {
        return this.cfg?.memBytes ?? 0;
      }
      case NPU_REG.CYCLES: {
        return this.flight.cycles;
      }
      case NPU_REG.FAULT: {
        return this.flight.fault;
      }
      default: {
        return 0;
      }
    }
  }

  private status(): number {
    const { error, done } = this.flight;
    return (
      (this.isBusy ? GpuStatus.Busy : 0) |
      (error ? GpuStatus.Error : 0) |
      (this.present ? GpuStatus.Present : 0) |
      (done ? GpuStatus.Done : 0)
    );
  }

  write(off: number, val: number): void {
    if (off >= NPU_MEM) {
      this.writeMem(off - NPU_MEM, val);
      return;
    }
    const reg = off & ~3,
      sh = 8 * (off & 3);
    if (reg === NPU_REG.DESC) {
      this.descAt = putByte(this.descAt, sh, val);
    } else if (reg === NPU_REG.COUNT) {
      this.count = putByte(this.count, sh, val);
    } else if (reg === NPU_REG.CMD && off === reg) {
      this.launch(val & 0xff);
    }
  }

  private writeMem(o: number, val: number): void {
    const { core } = this;
    if (!core || o >= core.mem.length * 4) {
      return;
    }
    if ((o & 3) === 0) {
      this.hostWrites++;
      this.lastWrite = o;
    }
    core.mem[o >>> 2] = putByte(core.mem[o >>> 2] ?? 0, 8 * (o & 3), val);
  }

  private launch(cmd: number): void {
    const { core } = this;
    const listWords = this.count * NPU_DESC_WORDS;
    if (
      cmd !== 1 ||
      !core ||
      this.isBusy ||
      this.count === 0 ||
      this.descAt % 4 !== 0 ||
      this.descAt / 4 + listWords > core.mem.length
    ) {
      this.flight.refuse();
      return;
    }
    this.flight.start();
    this.active = true;
  }

  tick(): void {
    const { core } = this;
    if (core && this.isBusy) {
      const due = this.flight.tick(core, this.count);
      if (due !== null) {
        this.execute(core, due);
      }
    }
  }

  /** Run descriptor `index` of the list and log it. */
  private execute(core: NpuCore, index: number): void {
    const { flight, count } = this;
    const w = this.descAt / 4 + index * NPU_DESC_WORDS;
    const op = core.mem[w] ?? 0,
      a = core.words[w + 1] ?? 0,
      b = core.mem[w + 2] ?? 0,
      seen = core.touched(op, a, b),
      step = { index, count, op, a, b };
    try {
      const cost = core.exec(op, a, b);
      flight.note(core, { ...step, cost, fault: false }, seen);
      flight.ran(cost, count);
    } catch (error) {
      if (!(error instanceof NpuFaultError)) {
        throw error;
      }
      flight.note(core, { ...step, cost: 0, fault: true }, seen);
      flight.faulted();
    }
  }
}
