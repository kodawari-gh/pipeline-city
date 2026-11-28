// One streaming multiprocessor of the SM engines (warp.ts has the machine's description): its warps, their scheduler,
// scoreboard and memory unit.

import * as isa from '../isa/isa';
import * as gpuref from '../isa/ref';
import type { GpuSmView, GpuWarpView } from './engine';
import type * as gpuMem from './memsys';

/** Cycles before the first issue (fetch and decode of the first instruction) and after the last (execute, write-back). */
const WARP_FILL = 2;
const WARP_DRAIN = 2;
/** Cycles a warp cannot issue after a taken branch. */
const WARP_BRANCH_PENALTY = 2;

type State = 'ready' | 'barrier' | 'done';

interface Warp {
  ref: gpuref.GpuRef;
  state: State;
  /** First cycle the warp may issue again (a taken branch, or a barrier it was released from). */
  nextIssue: number;
  /** Cycle at which each vector register's data is back (0 = not pending). */
  pending: number[];
  /** Why the warp could not issue in the last scheduler pass. */
  blocked: 'mem' | 'branch' | 'unit' | null;
}

interface RegUse {
  reads: number[];
  writes: number | null;
}

const noRegs = (): RegUse => ({ reads: [], writes: null });
const twoReads = (i: isa.GpuInstr): RegUse => ({ reads: [i.rs1, i.rs2], writes: null });

/** Registers an instruction reads and writes (by format). */
const REG_USE: Record<isa.GpuOpSpec['fmt'], (i: isa.GpuInstr) => RegUse> = {
  R: (i) => ({ reads: [i.rs1, i.rs2], writes: i.rd }),
  I: (i) => ({ reads: i.name === 'vli' ? [] : [i.rs1], writes: i.rd }),
  D: (i) => ({ reads: [], writes: i.rd }),
  S: twoReads,
  M: twoReads,
  O: noRegs,
  N: noRegs,
};

function regUse(i: isa.GpuInstr): RegUse {
  const f = isa.GPU_SPEC_BY_NAME.get(i.name)?.fmt;
  return f === undefined ? noRegs() : REG_USE[f](i);
}

const popcount = (m: number): number => {
  let n = 0;
  for (let x = m >>> 0; x; x &= x - 1) {
    n++;
  }
  return n;
};

function viewState(wp: Warp): GpuWarpView['state'] {
  if (wp.state !== 'ready') {
    return wp.state;
  }
  return wp.blocked === 'mem' ? 'wait-mem' : 'ready';
}

/** What an instruction that is not a memory access does to its warp's scheduling. */
function schedule(wp: Warp, { name, taken, cycle }: { name: string; taken: boolean; cycle: number }): void {
  if (name === 'jmp' || (name === 'bany' && taken)) {
    wp.nextIssue = cycle + 1 + WARP_BRANCH_PENALTY;
  } else if (name === 'bar') {
    wp.state = 'barrier';
  } else if (name === 'halt') {
    wp.state = 'done';
  }
}

/** What an SM is built from: `laneBase` is the card's number of its first lane. */
export interface SmCoreShape {
  index: number;
  mem: Uint32Array;
  memsys: gpuMem.GpuMemSystem;
  warps: number;
  warpLanes: number;
  laneBase: number;
  banks: number;
}

/** One streaming multiprocessor: its warps, scheduler and memory unit. */
export class SmCore {
  readonly index: number;
  readonly mem: Uint32Array;
  readonly memsys: gpuMem.GpuMemSystem;
  readonly nWarps: number;
  readonly warpLanes: number;
  readonly warps: Warp[];
  /** Instructions issued by each warp, and the SM's other counters (the engine adds them up). */
  readonly issued: number[];
  instructions = 0;
  conflictCycles = 0;
  idleLaneSlots = 0;
  stallCycles = 0;
  drainAt = 0;
  private last = -1;
  private memFree = 0;

  constructor(shape: SmCoreShape) {
    const { mem, warps, warpLanes, laneBase, banks } = shape;
    this.index = shape.index;
    this.mem = mem;
    this.memsys = shape.memsys;
    this.nWarps = warps;
    this.warpLanes = warpLanes;
    this.warps = Array.from({ length: warps }, (_, k): Warp => ({
      ref: new gpuref.GpuRef({
        lanes: warpLanes,
        memBytes: mem.length * 4,
        banks,
        mem,
        laneBase: laneBase + k * warpLanes,
      }),
      state: 'done',
      nextIssue: 0,
      pending: Array.from({ length: 8 }, () => 0),
      blocked: null,
    }));
    this.issued = Array.from({ length: warps }, () => 0);
  }

  get lanes(): number {
    return this.nWarps * this.warpLanes;
  }
  get done(): boolean {
    return this.warps.every((x) => x.state === 'done');
  }

  /** `activeLanes` = the launch's lanes that fall on this SM. */
  reset(pc: number, activeLanes: number): void {
    for (const [k, wp] of this.warps.entries()) {
      const n = Math.max(0, Math.min(this.warpLanes, activeLanes - k * this.warpLanes));
      wp.ref.reset(pc, n);
      wp.state = n > 0 ? 'ready' : 'done';
      wp.nextIssue = WARP_FILL;
      wp.pending.fill(0);
      wp.blocked = null;
    }
    this.last = -1;
    this.memFree = 0;
    this.drainAt = 0;
    this.instructions = 0;
    this.conflictCycles = 0;
    this.idleLaneSlots = 0;
    this.stallCycles = 0;
    this.issued.fill(0);
  }

  views(): GpuSmView {
    return {
      warps: this.warps.map((wp): GpuWarpView => ({
        pc: wp.ref.pc,
        mask: wp.ref.mask,
        stack: [...wp.ref.stack],
        state: viewState(wp),
      })),
    };
  }

  private peek(wp: Warp): isa.GpuInstr | null {
    const { pc } = wp.ref;
    const word = pc % 4 === 0 && pc >= 0 ? this.mem[pc / 4] : undefined;
    return word === undefined ? null : isa.gpuDecode(word);
  }

  /** Whether the warp can issue its next instruction this cycle; records why not. */
  private ready(wp: Warp, cycle: number): boolean {
    wp.blocked = null;
    if (wp.state !== 'ready') {
      return false;
    }
    if (cycle < wp.nextIssue) {
      wp.blocked = 'branch';
      return false;
    }
    const i = this.peek(wp);
    if (!i) {
      return true; // an illegal fetch faults when it issues
    }
    const { reads, writes } = regUse(i);
    if ((writes === null ? reads : [...reads, writes]).some((r) => (wp.pending[r] ?? 0) > cycle)) {
      wp.blocked = 'mem';
      return false;
    }
    if ((i.name === 'vld' || i.name === 'vst') && this.memFree > cycle) {
      wp.blocked = 'unit';
      return false;
    }
    return true;
  }

  /** The scheduler: the next ready warp after the one that issued last. */
  private pick(cycle: number): { k: number; wp: Warp } | null {
    for (let n = 1; n <= this.nWarps; n++) {
      const k = (this.last + n + this.nWarps) % this.nWarps;
      const wp = this.warps[k];
      if (wp && this.ready(wp, cycle)) {
        return { k, wp };
      }
    }
    return null;
  }

  /** Run card cycle `cycle` on this SM. Returns the instruction issued, or null. */
  step(cycle: number): gpuref.GpuStep | null {
    const picked = this.pick(cycle);
    if (!picked) {
      if (!this.done) {
        this.stallCycles++;
      }
      return null;
    }
    const { k, wp } = picked,
      { ref } = wp;
    const before = ref.pc;
    const i = this.peek(wp);
    ref.step();
    const s = ref.lastStep;
    if (!s) {
      throw new Error('an issued warp ran no instruction');
    }
    this.last = k;
    this.instructions++;
    this.issued[k] = (this.issued[k] ?? 0) + 1;
    this.idleLaneSlots += this.warpLanes - popcount(s.mask);
    this.drainAt = Math.max(this.drainAt, cycle + 1 + WARP_DRAIN);

    let timing: Pick<gpuref.GpuStep, 'cost' | 'banks' | 'stall'> = { cost: 1, banks: null, stall: null };
    if (i && (s.name === 'vld' || s.name === 'vst')) {
      timing = this.access(wp, i, cycle);
    } else {
      schedule(wp, { name: s.name, taken: ref.pc !== before + 4, cycle });
    }
    this.release(cycle);
    return {
      ...s,
      ...timing,
      startCycle: cycle,
      sm: this.index,
      warp: k,
      stackDepth: ref.stack.length,
      maskAfter: ref.mask,
    };
  }

  /** A load or store: the memory unit is busy for its rounds, a load's register waits for the data. */
  private access(wp: Warp, i: isa.GpuInstr, cycle: number): Pick<gpuref.GpuStep, 'cost' | 'banks' | 'stall'> {
    const acc =
      i.name === 'vld' ? this.memsys.load(this.index, wp.ref.lastAddrs, cycle) : this.memsys.store(wp.ref.lastAddrs);
    this.memFree = cycle + acc.rounds;
    this.conflictCycles += acc.rounds - 1;
    if (i.name === 'vld' && acc.latency > 0) {
      wp.pending[i.rd] = cycle + acc.latency;
    }
    return { cost: acc.rounds, banks: acc.perBank, stall: acc.rounds > 1 ? 'bank' : null };
  }

  /** Let the warps go once every warp that is not done waits at the barrier. */
  private release(cycle: number): void {
    const live = this.warps.filter((x) => x.state !== 'done');
    if (live.length === 0 || !live.every((x) => x.state === 'barrier')) {
      return;
    }
    for (const x of live) {
      x.state = 'ready';
      x.nextIssue = cycle + 1;
    }
  }
}
