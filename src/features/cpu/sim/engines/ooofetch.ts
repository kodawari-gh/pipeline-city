// FETCH: one lane per cycle fetches a group of up to `width` instructions along the predicted path. See ooostate.ts for
// the class chain.

import { OooDispatch } from './ooodispatch';
import type { Lane } from './ooolane';
import { F_CTRL, Os } from './ooostate';
import { F, OP_ECALL } from './ops';
import { FetchStall, OooPart } from './view';

export abstract class OooFront extends OooDispatch {
  /**
   * FETCH: a group of up to `width` for one lane, ended by any control instruction. The lane with fewer instructions in flight goes first;
   * one that cannot fetch (stopped, queue full, waiting for the instruction cache) leaves the turn to the other.
   */
  protected fetchStage(): void {
    const nl = this.cores.length;
    const first = this.firstFetchLane();
    for (let i = 0; i < nl; i++) {
      const L = this.lane((first + i) % nl);
      if (L.halted) {
        continue;
      }
      const block = this.fetchBlock(L);
      if (block !== FetchStall.None) {
        this.ov.stall[OooPart.Fetch] = block;
        continue;
      }
      if (this.fetchGroup(L)) {
        return;
      }
    }
  }

  private firstFetchLane(): number {
    if (this.cores.length < 2) {
      return 0;
    }
    const lead = this.lane(1).inflight - this.lane(0).inflight;
    return lead < 0 || (lead === 0 && (this.cycleNo & 1) === 1) ? 1 : 0;
  }

  /** What keeps lane `L` from fetching at all, or `FetchStall.None`. */
  private fetchBlock(L: Lane): number {
    if (L.stopped || L.hold) {
      return FetchStall.Stopped;
    }
    return L.fqN + this.width > this.fqCap ? FetchStall.QueueFull : FetchStall.None;
  }

  /** Fetch a group for lane `L`; false when nothing came in (the instruction cache holds it), so the other lane may try. */
  private fetchGroup(L: Lane): boolean {
    this.ov.stall[OooPart.Fetch] = FetchStall.None;
    this.on(L.t);
    const smt = this.cores.length > 1;
    if (smt) {
      this.swapFetchWait(L.fw);
    }
    const fetched = this.fillQueue(L);
    if (smt) {
      this.swapFetchWait(L.fw);
    }
    return fetched;
  }

  private fillQueue(L: Lane): boolean {
    for (let l = 0; l < this.width; l++) {
      if (!this.fetchReady(L.pc)) {
        this.ov.stall[OooPart.Fetch] = FetchStall.ICache;
        return l > 0;
      }
      if (this.fetchOne(L)) {
        return true;
      }
    }
    return true;
  }

  /** Fetch one instruction of lane `L` into its fetch queue; returns true if the fetch group ends (control instruction). */
  private fetchOne(L: Lane): boolean {
    const p = this.pool;
    const s = this.freeSlots[--this.freeN] ?? 0;
    const id = this.ov.nextId++;
    const { pc } = L;
    this.fetchInto(s, pc);
    p.decodeSlot(s);
    p.thread[s] = L.t;
    this.ov.startRow(id, pc, p.word[s] ?? 0);
    this.ov.setThread(id, L.t);
    const next = this.predictNext(s, pc);
    p.predNext[s] = next;
    L.pc = next;
    this.slotId[s] = id;
    this.ost[s] = Os.Fetched;
    this.prodSA[s] = -1;
    this.prodSB[s] = -1;
    L.fq[L.fqN++] = s;
    if (p.op[s] === OP_ECALL) {
      L.stopped = true;
      return true;
    }
    return (this.flagsOf(s) & F_CTRL) !== 0;
  }

  /** The pc fetch goes on with after the instruction in slot `s`: the predicted path. */
  private predictNext(s: number, pc: number): number {
    const f = this.flagsOf(s);
    const jumps = (f & F.Branch) === 0 ? (f & F.Jal) !== 0 : this.pred.predict(pc);
    return (jumps ? pc + (this.pool.imm[s] ?? 0) : pc + 4) >>> 0;
  }
}
