// COMMIT: finished instructions retire in program order. Registers and memory change only here, so the architectural
// state is precise at every halt. See ooostate.ts for the class chain.

import { MMU_BASE, MMU_SIZE } from '@/core/sim/memmap';
import type { Lane } from './ooolane';
import { OooSquash } from './ooosquash';
import { countUp, Os } from './ooostate';
import { F, OP_ECALL, OP_SW } from './ops';
import { CommitStall, Counter, OooPart, StageCode } from './view';

export abstract class OooCommit extends OooSquash {
  /** COMMIT: up to `commitWidth` finished instructions retire, each lane in program order. False when the cycle ends here. */
  protected commitStage(): boolean {
    for (let n = 0; n < this.commitWidth; n++) {
      const L = this.commitLane();
      if (L === null) {
        if (n === 0) {
          this.ov.stall[OooPart.Commit] = this.robTotal() === 0 ? CommitStall.Empty : CommitStall.HeadPending;
        }
        return true;
      }
      if (!this.commitHead(L)) {
        return false;
      }
    }
    return true;
  }

  /** The lane whose oldest instruction is finished, the older one if both are; null when none can retire. */
  private commitLane(): Lane | null {
    let best: Lane | null = null;
    let bestId = Number.POSITIVE_INFINITY;
    for (let t = 0; t < this.cores.length; t++) {
      const L = this.lane(t);
      if (L.robN === 0) {
        continue;
      }
      const s = L.rob[L.robHead] ?? 0;
      const id = this.slotId[s] ?? 0;
      if (this.ost[s] === Os.Done && id < bestId) {
        best = L;
        bestId = id;
      }
    }
    return best;
  }

  /** Retire the oldest instruction of lane `L`. False when the cycle ends with it (a page fault, or the last thread's ecall). */
  private commitHead(L: Lane): boolean {
    const s = L.rob[L.robHead] ?? 0;
    const id = this.slotId[s] ?? 0;
    const op = this.pool.op[s] ?? 0;
    if ((this.pool.fault[s] ?? 0) !== 0) {
      // A page fault, now known to be on the right path: it is the oldest of its thread, everything older has retired.
      this.faultAtCommit(L, s, id);
      return false;
    }
    if (op === 0) {
      this.execute(s); // an illegal instruction reached commit: this throws a RangeError
    }
    this.on(L.t);
    L.rob[L.robHead] = -1;
    L.robHead = (L.robHead + 1) % this.rcap;
    L.robN--;
    const mmuWrite = this.writeBack(L, s);
    this.ost[s] = Os.Committed;
    this.freeSlots[this.freeN++] = s;
    this.retire(id, op);
    countUp(this.ov.threadRetired, L.t);
    this.ov.mark(id, StageCode.C);
    if (mmuWrite) {
      this.refetchAfter(L, s, id);
    }
    return op !== OP_ECALL || this.commitEcall(L, s, id);
  }

  /** The translation state just changed: everything younger was fetched and translated under the old one, so it is thrown away and fetched again. */
  private refetchAfter(L: Lane, s: number, id: number): void {
    this.squashAfter(L, id);
    L.pc = ((this.pool.pc[s] ?? 0) + 4) >>> 0;
    L.stopped = false;
    this.bump(Counter.Flushes);
  }

  /** An ecall ends its thread; the engine halts when every thread is over. False when it halted. */
  private commitEcall(L: Lane, s: number, id: number): boolean {
    L.halted = true;
    L.pc = ((this.pool.pc[s] ?? 0) + 4) >>> 0;
    this.squashAfter(L, id);
    if (!this.allThreadsOver()) {
      return true;
    }
    this.isHalted = true;
    this.fetchPc = L.pc;
    this.snapshot();
    return false;
  }

  /** Whether every thread has halted (a parked thread has nothing left to run). */
  private allThreadsOver(): boolean {
    return this.cores.every((c, i) => this.lane(i).halted || c.intc.parked);
  }

  /** Apply the result of the retiring instruction in slot `s`. True for a store into the MMU registers. */
  private writeBack(L: Lane, s: number): boolean {
    const f = this.flagsOf(s);
    if ((f & F.Amo) !== 0) {
      // The read and the write were done when it issued as the oldest entry (nothing older was pending); only the register is left.
      this.commitReg(L, s);
      return false;
    }
    if ((f & F.Store) !== 0) {
      return this.commitStore(s);
    }
    if ((f & F.Writes) !== 0) {
      this.commitReg(L, s);
    }
    return false;
  }

  private commitReg(L: Lane, s: number): void {
    const rd = this.pool.rd[s] ?? 0;
    if (rd === 0) {
      return;
    }
    this.writeReg(rd, this.pool.res[s] ?? 0);
    if (L.rat[rd] === s) {
      L.rat[rd] = -1;
    }
  }

  private commitStore(s: number): boolean {
    const addr = this.pool.addr[s] ?? 0;
    const value = this.pool.b[s] ?? 0;
    if (this.pool.op[s] === OP_SW) {
      this.bus.store32(addr, value);
    } else {
      this.bus.store8(addr, value);
    }
    this.logMem(1, addr, value);
    return (addr - MMU_BASE) >>> 0 < MMU_SIZE;
  }

  /** The oldest instruction of a thread carries a page fault: it and everything younger in that thread are squashed (nothing of it has happened), the OS takes over. */
  private faultAtCommit(L: Lane, s: number, id: number): void {
    this.on(L.t);
    this.takeFault(s);
    L.pc = this.fetchPc;
    this.squashAfter(L, id - 1);
    L.stopped = false;
    this.bump(Counter.Flushes);
    this.snapshot();
  }
}
