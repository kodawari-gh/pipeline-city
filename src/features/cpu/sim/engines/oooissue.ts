// ISSUE: the oldest ready scheduler entry goes first (of both threads), onto a free unit. It reads its operands and
// executes here; its result is visible when the unit finishes. See ooostate.ts for the class chain.

import type { Lane } from './ooolane';
import { OooLoad } from './oooload';
import { countUp, HIT_LAT, Os } from './ooostate';
import { F, F_MEM, OP_IRET, OP_MUL } from './ops';
import { Counter, SchedWhy, StageCode, Unit } from './view';

export abstract class OooIssue extends OooLoad {
  /** The ROB entries of every lane in age order, for the issue stage: slot, lane and position in its ROB. */
  private readonly ordS = new Int32Array(this.robSize);
  private readonly ordL = new Int32Array(this.robSize);
  private readonly ordK = new Int32Array(this.robSize);

  /** ISSUE: oldest ready scheduler entry first (of both lanes), onto a free unit. */
  protected issueStage(): void {
    const total = this.agedEntries();
    for (let i = 0; i < total; i++) {
      const s = this.ordS[i] ?? 0;
      if (this.ost[s] === Os.Wait) {
        this.tryIssue(this.lane(this.ordL[i] ?? 0), this.ordK[i] ?? 0, s);
      }
    }
  }

  private tryIssue(L: Lane, k: number, s: number): void {
    const blocked = this.blockedWhy(k, s);
    if (blocked !== SchedWhy.None) {
      this.stay(s, blocked);
      return;
    }
    const u = this.freeUnit(s);
    if (u < 0) {
      this.stay(s, SchedWhy.Unit);
      this.countConflict(s, L.t);
      return;
    }
    const lat = this.startExecution(L, k, s);
    if (lat < 0) {
      this.stay(s, this.why);
      this.bump(Counter.LoadWaits);
      return;
    }
    this.launch(L.t, s, { u, lat });
  }

  /** The instruction stays in the scheduler, for the reason `why`. */
  private stay(s: number, why: number): void {
    this.ov.schedWhy[this.rsPos[s] ?? 0] = why;
  }

  /** Why the instruction cannot start yet, before a unit is looked for (`SchedWhy.None` if it can). */
  private blockedWhy(k: number, s: number): number {
    const readyA = this.ready(this.prodSA[s] ?? -1, this.prodIA[s] ?? -1);
    if (!readyA || !this.ready(this.prodSB[s] ?? -1, this.prodIB[s] ?? -1)) {
      return SchedWhy.Operands;
    }
    // iret reads the interrupt controller's EPC, which older stores may still be writing: it runs when it is the oldest.
    // An atomic reads and writes memory in one step, so it waits until it is the oldest (every older store has committed): never speculative.
    const mustBeOldest = this.pool.op[s] === OP_IRET || (this.flagsOf(s) & F.Amo) !== 0;
    return mustBeOldest && k !== 0 ? SchedWhy.Head : SchedWhy.None;
  }

  /** The unit the instruction can start on now, or -1. */
  private freeUnit(s: number): number {
    if ((this.flagsOf(s) & F_MEM) !== 0) {
      return this.ifFree(Unit.LSU);
    }
    if (this.pool.op[s] === OP_MUL) {
      return this.ifFree(Unit.MUL);
    }
    const alu = this.ifFree(Unit.ALU0);
    return alu < 0 ? this.ifFree(Unit.ALU1) : alu;
  }

  private ifFree(u: number): number {
    return (this.unitS[u] ?? -1) < 0 ? u : -1;
  }

  private countConflict(s: number, t: number): void {
    if (this.cores.length > 1 && this.heldByOther(s, t)) {
      this.bump(Counter.SmtUnitConflicts);
    }
  }

  /** A ready instruction found its unit busy: whether the instruction holding it (or one of the two ALUs) belongs to the other thread. */
  private heldByOther(s: number, t: number): boolean {
    if ((this.flagsOf(s) & F_MEM) !== 0) {
      return this.foreign(Unit.LSU, t);
    }
    if (this.pool.op[s] === OP_MUL) {
      return this.foreign(Unit.MUL, t);
    }
    return this.foreign(Unit.ALU0, t) || this.foreign(Unit.ALU1, t);
  }

  /** Whether unit `u` holds an instruction of a thread other than `t`. */
  private foreign(u: number, t: number): boolean {
    const s = this.unitS[u] ?? -1;
    return s >= 0 && this.pool.thread[s] !== t;
  }

  /** Read the operands and execute: returns the latency of the unit, or -1 if a load must wait. */
  private startExecution(L: Lane, k: number, s: number): number {
    this.on(L.t);
    this.readOperands(s);
    this.actual[s] = this.execute(s);
    return this.latency(L, k, s);
  }

  private readOperands(s: number): void {
    const f = this.flagsOf(s);
    const p = this.pool;
    p.a[s] = (f & F.Rs1) === 0 ? 0 : this.value(this.prodSA[s] ?? -1, this.prodIA[s] ?? -1, p.rs1[s] ?? 0);
    p.b[s] = (f & F.Rs2) === 0 ? 0 : this.value(this.prodSB[s] ?? -1, this.prodIB[s] ?? -1, p.rs2[s] ?? 0);
  }

  private latency(L: Lane, k: number, s: number): number {
    // The MMU refused the access: it completes as nothing and the fault is taken at commit.
    if ((this.pool.fault[s] ?? 0) !== 0) {
      return 1;
    }
    const f = this.flagsOf(s);
    if ((f & F.Amo) !== 0) {
      return this.amoLatency(s);
    }
    if ((f & F.Load) !== 0) {
      return this.issueLoad(L, k, s);
    }
    return this.pool.op[s] === OP_MUL ? 3 : 1;
  }

  /** An atomic always goes through the L2 (never the L1): the access costs the miss cost; the word is read and written now. */
  private amoLatency(s: number): number {
    const addr = this.pool.addr[s] ?? 0;
    this.amoCheck(addr, this.pool.pc[s] ?? 0);
    this.amoApply(s);
    return HIT_LAT + this.missCost(addr);
  }

  /** Move the instruction from the scheduler to unit `u` for `lat` cycles. */
  private launch(t: number, s: number, { u, lat }: { u: number; lat: number }): void {
    this.unschedule(s);
    this.unitS[u] = s;
    this.ov.unitLeft[u] = lat;
    this.ov.unitTotal[u] = lat;
    this.ost[s] = Os.Issued;
    this.ov.mark(this.slotId[s] ?? 0, StageCode.X);
    this.bump(Counter.Issued);
    countUp(this.ov.threadIssued, t);
  }

  /** Operand availability: no in-flight producer (value in the register file), or the producer has executed. */
  private ready(ps: number, pid: number): boolean {
    if (ps < 0 || this.slotId[ps] !== pid) {
      return true;
    }
    const st = this.ost[ps];
    return st === Os.Committed || st === Os.Done;
  }

  private value(ps: number, pid: number, r: number): number {
    if (ps >= 0 && this.slotId[ps] === pid && this.ost[ps] === Os.Done) {
      return this.pool.res[ps] ?? 0;
    }
    return r === 0 ? 0 : (this.regs[r] ?? 0);
  }

  /** Fill `ordS`/`ordL`/`ordK` with every ROB entry of every lane, oldest first, and return how many. */
  private agedEntries(): number {
    return this.cores.length === 1 ? this.agedOne() : this.agedMerge();
  }

  private agedOne(): number {
    const L = this.lane(0);
    for (let k = 0; k < L.robN; k++) {
      this.putAged(k, L, k);
    }
    return L.robN;
  }

  private putAged(i: number, L: Lane, k: number): void {
    this.ordS[i] = this.robSlot(L, k);
    this.ordL[i] = L.t;
    this.ordK[i] = k;
  }

  private agedMerge(): number {
    const at = [0, 0];
    let total = 0;
    for (let L = this.oldestAt(at); L !== null; L = this.oldestAt(at)) {
      const k = at[L.t] ?? 0;
      this.putAged(total, L, k);
      total++;
      at[L.t] = k + 1;
    }
    return total;
  }

  /** The lane whose next unlisted ROB entry (at position `at[t]`) is the oldest, or null when all are listed. */
  private oldestAt(at: readonly number[]): Lane | null {
    let best: Lane | null = null;
    let bestId = Number.POSITIVE_INFINITY;
    for (let t = 0; t < this.cores.length; t++) {
      const L = this.lane(t);
      const k = at[t] ?? 0;
      if (k >= L.robN) {
        continue;
      }
      const id = this.slotId[this.robSlot(L, k)] ?? 0;
      if (id < bestId) {
        best = L;
        bestId = id;
      }
    }
    return best;
  }
}
