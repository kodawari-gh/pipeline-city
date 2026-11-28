// DISPATCH (rename) and the decode refill that feeds it. See ooostate.ts for the class chain.

import type { Lane } from './ooolane';
import { OooIssue } from './oooissue';
import { MAX_SMT_THREADS } from './ooosettings';
import { Os } from './ooostate';
import { F, OP_ECALL } from './ops';
import { Counter, DispatchStall, OooPart, SchedWhy, StageCode } from './view';

/** Nothing to execute: done on arrival (ecall halts / illegal throws at commit). */
function isInstant(op: number): boolean {
  return op === 0 || op === OP_ECALL;
}

/** The slot that will write source register `r` of lane `L`, or -1. */
function writerOf(L: Lane, used: number, r: number): number {
  return used !== 0 && r !== 0 ? (L.rat[r] ?? -1) : -1;
}

export abstract class OooDispatch extends OooIssue {
  /** Threads already counted as stalled on a full structure this cycle. */
  private readonly seen = new Uint8Array(MAX_SMT_THREADS);

  /** DISPATCH (rename): ROB slot + scheduler slot, operand sources through the lane's RAT. Each slot goes to the first lane (in turn) that can take its next instruction. */
  protected dispatchStage(): void {
    this.seen.fill(0);
    for (let n = 0; n < this.width; n++) {
      if (!this.dispatchSlot(n)) {
        return;
      }
    }
  }

  /** Decode refill from the fetch queues. */
  protected decodeStage(): void {
    for (let t = 0; t < this.cores.length; t++) {
      const L = this.lane(t);
      while (L.dqN < this.width && L.fqN > 0) {
        const s = L.takeFetched();
        L.dq[L.dqN++] = s;
        this.ost[s] = Os.Decoded;
      }
    }
  }

  /** Fill dispatch slot `n`; false when no lane can use it, and the cause of the stall is shown. */
  private dispatchSlot(n: number): boolean {
    const nl = this.cores.length;
    let anyDq = false;
    let why: number = DispatchStall.None;
    for (let i = 0; i < nl; i++) {
      const L = this.lane((this.cycleNo + n + i) % nl);
      if (L.dqN === 0) {
        continue;
      }
      anyDq = true;
      const full = this.fullFor(L);
      if (full === DispatchStall.None) {
        this.dispatch(L);
        return true;
      }
      if (full === DispatchStall.RobFull || why === DispatchStall.None) {
        why = full;
      }
    }
    if (anyDq) {
      this.ov.stall[OooPart.Dispatch] = why;
    } else if (n === 0) {
      this.ov.stall[OooPart.Dispatch] = DispatchStall.Empty;
    }
    return false;
  }

  /** The structure that keeps lane `L`'s next instruction out, or `DispatchStall.None`. */
  private fullFor(L: Lane): number {
    if (L.robN >= this.rcap) {
      return this.countFull(L.t, Counter.StallRobFull, DispatchStall.RobFull);
    }
    if (!isInstant(this.pool.op[L.dq[0] ?? 0] ?? 0) && this.rsN >= this.schedSize) {
      return this.countFull(L.t, Counter.StallSchedFull, DispatchStall.SchedFull);
    }
    return DispatchStall.None;
  }

  /** Count the stall once per thread and cycle. */
  private countFull(t: number, counter: number, why: number): number {
    if (this.seen[t] === 0) {
      this.seen[t] = 1;
      this.bump(counter);
    }
    return why;
  }

  private dispatch(L: Lane): void {
    const s = L.takeDecoded();
    this.rename(L, s);
    L.rob[(L.robHead + L.robN) % this.rcap] = s;
    L.robN++;
    if (isInstant(this.pool.op[s] ?? 0)) {
      this.ost[s] = Os.Done;
    } else {
      this.reserve(s);
    }
    this.ov.mark(this.slotId[s] ?? 0, StageCode.S);
  }

  /** Take the operand sources from the lane's RAT, then claim the destination register. */
  private rename(L: Lane, s: number): void {
    const f = this.flagsOf(s);
    const p = this.pool;
    const pa = writerOf(L, f & F.Rs1, p.rs1[s] ?? 0);
    const pb = writerOf(L, f & F.Rs2, p.rs2[s] ?? 0);
    this.prodSA[s] = pa;
    this.prodIA[s] = pa >= 0 ? (this.slotId[pa] ?? -1) : -1;
    this.prodSB[s] = pb;
    this.prodIB[s] = pb >= 0 ? (this.slotId[pb] ?? -1) : -1;
    const rd = p.rd[s] ?? 0;
    if ((f & F.Writes) !== 0 && rd !== 0) {
      L.rat[rd] = s;
    }
  }

  /** Take the first free scheduler slot. */
  private reserve(s: number): void {
    let pos = 0;
    while ((this.rsS[pos] ?? -1) >= 0) {
      pos++;
    }
    this.rsS[pos] = s;
    this.ov.schedWhy[pos] = SchedWhy.None;
    this.rsPos[s] = pos;
    this.rsN++;
    this.ost[s] = Os.Wait;
  }
}
