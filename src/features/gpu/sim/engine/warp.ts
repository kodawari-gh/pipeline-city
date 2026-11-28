// The SM engines (docs/GPU.md section 4): `warp` (gpu2) is one SM whose lanes are split into warps, `multi` (gpu3) is several of them on one
// card with caches (multi.ts). Every warp has its own pc, execution mask, mask stack and registers (a `gpuref.GpuRef` of its lanes on the shared card
// memory, so the instruction semantics are the reference interpreter's); `SmCore` (smcore.ts) adds the timing around them:
//
//   issue      one instruction per cycle per SM, from the next ready warp after the one that issued last (round robin)
//   pipeline   fetch, decode, issue, execute, memory / write-back. An instruction issued in cycle t was fetched in t-2, decoded in t-1,
//              executes in t+1 and writes back in t+2; the first issue is in cycle FILL and the card is done DRAIN cycles after the last
//   scoreboard a load marks its destination pending until its data is back; an instruction that reads or writes a pending register waits
//              (ALU results are forwarded, so ALU work never stalls); only that warp waits, the others keep issuing
//   memory     the coalescer and bank arbiter (memsys.ts) turn the lanes' addresses into rounds and a latency; the SM's memory unit is
//              busy for the rounds, so a second memory instruction of the SM waits for it
//   branches   a taken branch is known at execute: the warp cannot issue for BRANCH_PENALTY cycles (another warp fills them)
//   bar        a warp that issues `bar` waits until every warp of its SM that is not done has reached it

import type * as gpuref from '../isa/ref';
import type { DataCache } from '@/features/cpu/sim/engines/cache';
import type { GpuCacheView, GpuEngine, GpuSmView, WarpConfig } from './engine';
import * as gpuMem from './memsys';
import { SmCore } from './smcore';

/** The shape every SM engine is built from. */
export interface SmEngineShape {
  sms: number;
  warps: number;
  lanes: number;
  memBytes: number;
  banks: number;
  mem: Omit<gpuMem.GpuMemConfig, 'banks' | 'sms'>;
}

/** One or more SMs on one card memory, stepped together one cycle at a time (SM 0 first). */
export class SmEngine implements GpuEngine {
  readonly lanes: number;
  readonly banks: number;
  readonly mem: Uint32Array;
  readonly memsys: gpuMem.GpuMemSystem;
  readonly cores: SmCore[];
  /** Instructions issued in the last cycle, one per SM that issued. */
  issuedNow: gpuref.GpuStep[] = [];
  cycles = 0;
  private readonly all: SmCore['warps'];
  private readonly regsOut: Int32Array[];
  private last = 0;
  private started = false;

  constructor(shape: SmEngineShape) {
    const { sms, warps, lanes } = shape;
    if (!Number.isInteger(warps) || warps < 1 || !Number.isInteger(sms) || sms < 1 || lanes % (sms * warps) !== 0) {
      throw new RangeError(`${lanes} lanes do not split into ${sms} SMs of ${warps} warps`);
    }
    this.lanes = lanes;
    this.banks = Math.max(1, shape.banks);
    this.mem = new Uint32Array(shape.memBytes / 4);
    this.memsys = new gpuMem.GpuMemSystem({ ...shape.mem, banks: this.banks, sms });
    const warpLanes = lanes / (sms * warps);
    const core = (index: number): SmCore =>
      new SmCore({
        index,
        mem: this.mem,
        memsys: this.memsys,
        warps,
        warpLanes,
        laneBase: index * warps * warpLanes,
        banks: this.banks,
      });
    this.cores = Array.from({ length: sms }, (_, k) => core(k));
    this.all = this.cores.flatMap((c) => c.warps);
    this.regsOut = Array.from({ length: this.all[0]!.ref.regs.length }, () => new Int32Array(lanes));
    this.reset();
  }

  get warps(): number {
    return this.cores[0]!.nWarps;
  }
  get warpLanes(): number {
    return this.cores[0]!.warpLanes;
  }
  get instructions(): number {
    return this.cores.reduce((n, c) => n + c.instructions, 0);
  }
  get conflictCycles(): number {
    return this.cores.reduce((n, c) => n + c.conflictCycles, 0);
  }
  get idleLaneSlots(): number {
    return this.cores.reduce((n, c) => n + c.idleLaneSlots, 0);
  }
  /** Cycles in which an SM had live warps and issued nothing (summed over SMs). */
  get stallCycles(): number {
    return this.cores.reduce((n, c) => n + c.stallCycles, 0);
  }

  get regs(): Int32Array[] {
    const wl = this.warpLanes;
    for (const [k, wp] of this.all.entries()) {
      for (const [n, r] of wp.ref.regs.entries()) {
        this.regsOut[n]!.set(r, k * wl);
      }
    }
    return this.regsOut;
  }
  /** The warps' masks side by side (warp k of the card in bits k*warpLanes..). */
  get mask(): number {
    const wl = this.warpLanes;
    return this.all.reduce((m, wp, k) => (m | (wp.ref.mask << (k * wl))) >>> 0, 0);
  }
  get stack(): readonly number[] {
    const wl = this.warpLanes;
    const depth = Math.max(...this.all.map((wp) => wp.ref.stack.length));
    return Array.from({ length: depth }, (_, d) =>
      this.all.reduce((m, wp, k) => (m | ((wp.ref.stack[d] ?? 0) << (k * wl))) >>> 0, 0),
    );
  }
  get pc(): number {
    return this.all[this.last]!.ref.pc;
  }
  get halted(): boolean {
    return (
      this.started && this.cores.every((c) => c.done) && this.cycles >= Math.max(...this.cores.map((c) => c.drainAt))
    );
  }

  reset(pc = 0, activeLanes = this.lanes): void {
    const per = this.cores[0]!.lanes;
    for (const [k, c] of this.cores.entries()) {
      c.reset(pc, Math.max(0, Math.min(per, activeLanes - k * per)));
    }
    this.memsys.invalidate();
    this.cycles = 0;
    this.last = 0;
    this.issuedNow = [];
    this.started = true;
  }

  smViews(): GpuSmView[] {
    return this.cores.map((c) => c.views());
  }

  cacheViews(): GpuCacheView[] {
    const { lineWords } = this.memsys.cfg,
      out: GpuCacheView[] = [];
    const of = (level: GpuCacheView['level'], c: DataCache, sm?: number): GpuCacheView => ({
      level,
      ...(sm === undefined ? {} : { sm }),
      lineWords,
      lines: c
        .dump()
        .map((line) =>
          line < 0 ? null : { line, words: Array.from(this.mem.subarray(line * lineWords, (line + 1) * lineWords)) },
        ),
    });
    for (const [k, c] of this.memsys.l1.entries()) {
      if (c) {
        out.push(of('L1', c, k));
      }
    }
    if (this.memsys.l2) {
      out.push(of('L2', this.memsys.l2));
    }
    return out;
  }

  step(): gpuref.GpuStep | null {
    this.issuedNow = [];
    if (this.halted) {
      return null;
    }
    const cycle = this.cycles++;
    for (const c of this.cores) {
      const s = c.step(cycle);
      if (s) {
        this.issuedNow.push(s);
        this.last = c.index * c.nWarps + (s.warp ?? 0);
      }
    }
    return this.issuedNow[0] ?? null;
  }
}

/** gpu2: one SM, no caches. */
export class WarpEngine extends SmEngine {
  constructor(cfg: WarpConfig) {
    super({
      sms: 1,
      warps: cfg.warps,
      lanes: cfg.lanes,
      memBytes: cfg.memBytes,
      banks: cfg.banks,
      mem: { lineWords: cfg.lineWords, globalLatency: cfg.globalLatency },
    });
  }
  /** Instructions issued by each warp. */
  get issued(): number[] {
    return this.cores[0]!.issued;
  }
}
