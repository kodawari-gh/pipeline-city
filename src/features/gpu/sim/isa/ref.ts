// Reference interpreter for the GPU ISA (src/sim/isa/gpu.ts): N lanes in lockstep, an execution mask with a mask stack,
// banked word memory on the card. Ground truth for the GPU engine, like ref.ts is for the CPU's. What each instruction does is in refops.ts.
//
// Timing is the one rule the engine copies (`gpuCost`): every instruction takes one cycle, and a vld / vst takes as many cycles as the
// busiest memory bank has distinct addresses to serve (lanes reading the same address share one access, so a broadcast is free). Lanes
// that are masked off do not touch memory.

import * as isa from './isa';
import * as ops from './refops';
import { GpuFault } from './fault';
import { must } from '../must';

export { GpuFault } from './fault';

export interface GpuRefConfig {
  /** Lanes that run in lockstep, 1..32. */
  lanes: number;
  /** Card memory in bytes (a multiple of 4). Kernel code and data share it. */
  memBytes: number;
  /** Memory banks; word `w` lives in bank `w % banks`. */
  banks: number;
  /** Card memory to run on instead of a private one (the warps of an SM share it); `memBytes` is then ignored. */
  mem?: Uint32Array;
  /** What `lane` gives lane 0 (a warp's first lane number on the card), default 0. */
  laneBase?: number;
}

/** Distinct addresses each bank has to serve for one access, `banks` entries (bank = word % banks). */
export function bankLoad(addrs: readonly number[], banks: number): number[] {
  const perBank = Array.from({ length: banks }, () => new Set<number>());
  for (const a of addrs) {
    must(perBank[(a >>> 2) % banks], 'memory bank').add(a);
  }
  return perBank.map((s) => s.size);
}

/** Cycles a memory access takes: the most distinct addresses any one bank has to serve (at least 1). */
export function bankCycles(addrs: readonly number[], banks: number): number {
  return Math.max(1, ...bankLoad(addrs, banks));
}

/** What an instruction does, for the card's view: ALU work, a load, a store, a mask change, a branch, or the rest. */
export type GpuStepKind = 'alu' | 'ld' | 'st' | 'mask' | 'br' | 'sys';

/** The instruction `step()` ran last: where it was, the mask it ran under, what it cost, and the bank loads of a vld / vst. */
export interface GpuStep {
  pc: number;
  name: string;
  kind: GpuStepKind;
  /** The execution mask the instruction ran under (before it changed it). */
  mask: number;
  cost: number;
  /** Distinct addresses per bank for a vld / vst, else null. */
  banks: number[] | null;
  /** The vector register the instruction writes (ALU work and loads), else null. */
  dest: number | null;
  /** The fields below are set by the engines; fixtures may leave them out. The raw instruction word. */
  word?: number;
  /** The execution mask after the instruction, and the mask stack depth after it. */
  maskAfter?: number;
  stackDepth?: number;
  /** The card cycle the instruction issued in (cycles elapsed since the launch started running). */
  startCycle?: number;
  /** Which SM and warp ran it (0, 0 on the unpipelined unit). */
  sm?: number;
  warp?: number;
  /** Why it took more than one cycle: a memory bank conflict, else null. */
  stall?: GpuStall | null;
  /** What a vld / vst touched in card memory, for the card's memory view. */
  mem?: ops.GpuMemTouch | undefined;
  /** The vector register values the instruction read and wrote, one word per lane of its unit (lane `lane0 + n`): `a` and `b` the source registers as they were, `d` the destination after. */
  vals?: { a?: number[]; b?: number[]; d?: number[] };
  lane0?: number;
}

/** Why an instruction (or a warp) lost cycles: memory bank conflicts, a pending load, a barrier. */
type GpuStall = 'bank' | 'mem' | 'barrier';

/** Every instruction not listed is ALU work. */
const STEP_KINDS: Record<string, GpuStepKind> = {
  vld: 'ld',
  vst: 'st',
  mseteq: 'mask',
  msetne: 'mask',
  msetlt: 'mask',
  msetge: 'mask',
  mpush: 'mask',
  melse: 'mask',
  mpop: 'mask',
  bany: 'br',
  jmp: 'br',
  bar: 'sys',
  halt: 'sys',
};

function popcount(m: number): number {
  let n = 0;
  for (let x = m >>> 0; x; x &= x - 1) {
    n++;
  }
  return n;
}

/** Copies of the source registers the instruction reads, as they are before it runs. */
function sources(i: isa.GpuInstr, regs: readonly Int32Array[]): { a?: number[]; b?: number[] } {
  const fmt = isa.GPU_SPEC_BY_NAME.get(i.name)?.fmt;
  const both = fmt === 'R' || fmt === 'M' || fmt === 'S';
  const usesA = both || (fmt === 'I' && i.name !== 'vli');
  const copy = (r: number): number[] => [...must(regs[r], 'vector register')];
  return { ...(usesA ? { a: copy(i.rs1) } : {}), ...(both ? { b: copy(i.rs2) } : {}) };
}

export class GpuRef {
  readonly lanes: number;
  readonly banks: number;
  /** Card memory as words. */
  readonly mem: Uint32Array;
  /** Vector registers: `regs[r][lane]`. */
  readonly regs: Int32Array[];
  /** Execution mask, bit n = lane n active. */
  mask = 0;
  readonly stack: number[] = [];
  pc = 0;
  halted = false;
  cycles = 0;
  instructions = 0;
  /** Cycles lost to bank conflicts (already inside `cycles`). */
  conflictCycles = 0;
  /** Lanes that were idle on the instructions run so far (divergence), summed over instructions. */
  idleLaneSlots = 0;
  /** The instruction the last `step()` ran (null before the first). */
  lastStep: GpuStep | null = null;
  /** Byte addresses the active lanes of the last vld / vst touched (empty for other instructions). */
  lastAddrs: number[] = [];
  /** What `lane` gives lane 0. */
  readonly laneBase: number;
  /** The mask with every lane set. */
  readonly all: number;

  constructor(cfg: GpuRefConfig) {
    if (!Number.isInteger(cfg.lanes) || cfg.lanes < 1 || cfg.lanes > 32) {
      throw new RangeError(`bad lane count ${cfg.lanes}`);
    }
    if (!cfg.mem && (cfg.memBytes % 4 !== 0 || cfg.memBytes < 4)) {
      throw new RangeError(`bad card memory size ${cfg.memBytes}`);
    }
    this.lanes = cfg.lanes;
    this.banks = Math.max(1, cfg.banks);
    this.mem = cfg.mem ?? new Uint32Array(cfg.memBytes / 4);
    this.laneBase = cfg.laneBase ?? 0;
    this.regs = Array.from({ length: isa.GPU_REG_COUNT }, () => new Int32Array(cfg.lanes));
    this.all = cfg.lanes === 32 ? 0xff_ff_ff_ff : (1 << cfg.lanes) - 1;
    this.reset();
  }

  /** Registers zero, every lane active, pc and the counters back at the start. Memory is left as it is. */
  reset(pc = 0, activeLanes = this.lanes): void {
    for (const r of this.regs) {
      r.fill(0);
    }
    this.mask = (activeLanes >= 32 ? 0xff_ff_ff_ff : (1 << activeLanes) - 1) >>> 0;
    this.stack.length = 0;
    this.pc = pc;
    this.halted = false;
    this.cycles = 0;
    this.instructions = 0;
    this.conflictCycles = 0;
    this.idleLaneSlots = 0;
    this.lastStep = null;
    this.lastAddrs = [];
  }

  /** Copy words into card memory at a byte address. */
  load(words: ArrayLike<number>, at = 0): void {
    if (at % 4 !== 0 || at < 0 || at / 4 + words.length > this.mem.length) {
      throw new RangeError(`load of ${words.length} words at ${at} does not fit`);
    }
    for (let k = 0; k < words.length; k++) {
      this.mem[at / 4 + k] = must(words[k], 'word') >>> 0;
    }
  }

  private fetch(): { i: isa.GpuInstr; word: number } {
    const word = this.pc % 4 === 0 && this.pc >= 0 ? this.mem[this.pc / 4] : undefined;
    if (word === undefined) {
      throw new GpuFault(this.pc, 'instruction fetch outside card memory');
    }
    const i = isa.gpuDecode(word);
    if (!i) {
      throw new GpuFault(this.pc, `illegal instruction 0x${word.toString(16)}`);
    }
    return { i, word };
  }

  /** Run one instruction. No-op once halted. */
  step(): void {
    if (this.halted) {
      return;
    }
    const { i, word } = this.fetch();
    const { mask, pc, cycles: startCycle } = this;
    const vals = sources(i, this.regs);
    this.lastAddrs = [];
    const done = ops.runOp({ m: this, i, mask, fault: (msg) => new GpuFault(pc, msg) });
    const banks = done.addrs ? bankLoad(done.addrs, this.banks) : null;
    const cost = Math.max(1, ...(banks ?? []));
    this.lastAddrs = done.addrs ?? [];
    this.conflictCycles += cost - 1;
    this.idleLaneSlots += this.lanes - popcount(mask);
    const kind = STEP_KINDS[i.name] ?? 'alu';
    const writes = kind === 'alu' || kind === 'ld';
    this.lastStep = {
      pc,
      name: i.name,
      kind,
      mask,
      cost,
      banks,
      dest: writes ? i.rd : null,
      word,
      maskAfter: this.mask,
      stackDepth: this.stack.length,
      startCycle,
      sm: 0,
      warp: 0,
      stall: cost > 1 ? 'bank' : null,
      ...(done.touch ? { mem: done.touch } : {}),
      vals: { ...vals, ...(writes ? { d: [...must(this.regs[i.rd], 'vector register')] } : {}) },
      lane0: this.laneBase,
    };
    this.cycles += cost;
    this.instructions++;
    this.pc = done.next ?? pc + 4;
  }

  /** Run until `halt`. Throws if it takes more than `maxInstructions` (a kernel stuck in a loop). */
  run(maxInstructions = 5_000_000): void {
    while (!this.halted) {
      if (this.instructions >= maxInstructions) {
        throw new GpuFault(this.pc, `no halt after ${maxInstructions} instructions`);
      }
      this.step();
    }
  }

  /** Words of card memory from a byte address, as signed numbers. */
  read(at: number, n: number): number[] {
    // oxlint-disable-next-line unicorn/prefer-math-trunc -- `| 0` reads the unsigned word as signed; Math.trunc would not
    return Array.from(this.mem.subarray(at / 4, at / 4 + n), (w) => w | 0);
  }
}
