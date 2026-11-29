// The in-order engine (the chain is listed in inorderstate.ts). This file: the back of the pipeline: WB, MEM and EX.

import { F_CTRL } from './inorderstate';
import { InOrderThreads } from './inorderthreads';
import { F, OP_ECALL } from './ops';
import { St } from './pool';
import { Cause, Counter, SlotKind, Stage } from './view';

export abstract class InOrderBack extends InOrderThreads {
  /** WB: results land in the register file (before this cycle's register reads). */
  protected writebackStage(): void {
    this.writeback();
    for (let l = 0; l < this.width; l++) {
      this.v.clearStage(Stage.WB * this.width + l);
    }
  }

  /** MEM: a data cache miss holds the whole pipe, unless another thread can run meanwhile. True when it holds. */
  protected memoryStage(): boolean {
    const { v, mask } = this;
    let frozen = false;
    for (let l = 0; l < this.width; l++) {
      const i = Stage.MEM * this.width + l;
      if (v.stageKind[i] !== SlotKind.Instr) {
        continue;
      }
      const s = (v.stageId[i] ?? 0) & mask;
      if (!this.memStep(s) && !(this.cores.length > 1 && this.tryBuffer(s))) {
        frozen = true;
      }
    }
    return frozen;
  }

  /** EX: operands, ALU, address generation, control-transfer resolution. */
  protected executeStage(): void {
    const { v, pool: p, mask } = this;
    for (let l = 0; l < this.width; l++) {
      const i = Stage.EX * this.width + l;
      if (v.stageKind[i] !== SlotKind.Instr) {
        continue;
      }
      const s = (v.stageId[i] ?? 0) & mask;
      if (this.cores.length > 1) {
        this.useThread(p.thread[s] ?? 0);
      }
      if (((p.state[s] ?? 0) & St.ExDone) === 0) {
        p.state[s] = (p.state[s] ?? 0) | St.ExDone;
        if (this.exStage(s, l)) {
          break; // a page fault: this and everything younger is gone
        }
      }
    }
  }

  /** Register writes and retirement for the WB occupants (the stage is not cleared). */
  protected writeback(): void {
    const { v, pool: p, mask } = this;
    for (let l = 0; l < this.width; l++) {
      const i = Stage.WB * this.width + l;
      if (v.stageKind[i] !== SlotKind.Instr) {
        continue;
      }
      const id = v.stageId[i] ?? 0;
      const s = id & mask;
      if (this.cores.length > 1) {
        this.useThread(p.thread[s] ?? 0);
      }
      const rd = p.rd[s] ?? 0;
      if ((this.flagsOf(s) & F.Writes) !== 0 && rd !== 0) {
        this.writeReg(rd, p.res[s] ?? 0);
      }
      this.retire(id, p.op[s] ?? 0);
    }
  }

  /** Newest write to register `r` in MEM (non-load) is bypassed; otherwise the register file. */
  private operand(r: number): number {
    if (r === 0) {
      return 0;
    }
    const { v, pool: p, mask } = this;
    for (let l = 0; l < this.width; l++) {
      const i = Stage.MEM * this.width + l;
      if (v.stageKind[i] !== SlotKind.Instr) {
        continue;
      }
      const m = (v.stageId[i] ?? 0) & mask;
      const f = this.flagsOf(m);
      if ((f & F.Writes) !== 0 && (f & F.Load) === 0 && p.rd[m] === r) {
        return p.res[m] ?? 0;
      }
    }
    return this.regs[r] ?? 0;
  }

  private faulted(s: number): boolean {
    return this.pool.fault[s] !== 0;
  }

  /** EX work for slot `s` in lane `lane`; true when it took a page fault (nothing of it or of anything younger survives). */
  private exStage(s: number, lane: number): boolean {
    if (this.faulted(s)) {
      return this.fault(s, lane); // a fetch fault, now known to be on the right path (EX is never speculative here)
    }
    const p = this.pool;
    const f = this.flagsOf(s);
    p.a[s] = (f & F.Rs1) === 0 ? 0 : this.operand(p.rs1[s] ?? 0);
    p.b[s] = (f & F.Rs2) === 0 ? 0 : this.operand(p.rs2[s] ?? 0);
    const next = this.execute(s);
    if (this.faulted(s)) {
      return this.fault(s, lane); // a load or store the MMU refused
    }
    if (p.op[s] === OP_ECALL) {
      // Stop fetching and squash anything fetched behind it.
      this.squash(Stage.IF, false);
      this.squash(Stage.ID, false);
      this.fetchStopped = true;
      this.fetchPc = next;
    } else if ((f & F_CTRL) !== 0) {
      this.resolve(s, next);
    }
    return false;
  }

  /** A control transfer resolves: train the predictor; a wrong fetch is squashed and fetch goes on at `next`. */
  private resolve(s: number, next: number): void {
    const p = this.pool;
    const isBranch = (this.flagsOf(s) & F.Branch) !== 0;
    if (isBranch) {
      this.bump(Counter.Branches);
      this.trainPred(p.pc[s] ?? 0, this.taken);
    }
    if (next === p.predNext[s]) {
      return;
    }
    this.bump(Counter.Flushes);
    if (isBranch) {
      this.bump(Counter.BranchMispredicts);
    }
    this.squash(Stage.IF, true);
    this.squash(Stage.ID, true);
    this.bump(Counter.StallFlush, 2);
    this.fetchPc = next;
  }

  /** A page fault at EX: this instruction and the ones behind it (the younger lanes of EX, ID and IF) are squashed; the older ones in MEM and WB finish. */
  private fault(s: number, lane: number): boolean {
    this.takeFault(s);
    for (let l = lane; l < this.width; l++) {
      this.kill(Stage.EX * this.width + l);
    }
    this.squash(Stage.IF, true);
    this.squash(Stage.ID, true);
    this.fetchStopped = false;
    this.bump(Counter.Flushes);
    return true;
  }

  /** Kill every occupant of a front-end stage; with `bubble` lane 0 becomes a flush bubble. */
  private squash(stage: number, bubble: boolean): void {
    for (let l = 0; l < this.width; l++) {
      this.kill(stage * this.width + l);
    }
    if (bubble) {
      this.v.setBubble(stage * this.width, Cause.Flush);
    }
  }
}
