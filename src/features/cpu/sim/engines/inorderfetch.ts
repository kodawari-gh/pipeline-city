// The in-order engine (the chain is listed in inorderstate.ts). This file: fetch.

import { InOrderIssue } from './inorderissue';
import { F_CTRL } from './inorderstate';
import { F, F_MEM, OP_ECALL } from './ops';
import { Cause, Counter, SlotKind, Stage } from './view';

export abstract class InOrderFront extends InOrderIssue {
  /** IF: fill an empty IF with up to `width` instructions, unless fetch waits or a load or store has the one memory port. */
  protected fetchStage(): void {
    if (this.cores.length > 1) {
      this.useThread(this.fetchThread);
    }
    if (!this.mayFetch()) {
      return;
    }
    if (this.options.sharedPort && this.memBusy()) {
      this.v.setBubble(Stage.IF * this.width, Cause.Struct);
      this.bump(Counter.StallStruct);
      return;
    }
    for (let l = 0; l < this.width; l++) {
      if (!this.fetchReady(this.fetchPc) || this.fetchOne(l)) {
        break;
      }
    }
  }

  private mayFetch(): boolean {
    return (
      this.v.stageKind[Stage.IF * this.width] === SlotKind.Empty &&
      !this.fetchStopped &&
      !this.hold &&
      !this.fetchIdle &&
      this.want < 0
    );
  }

  /** Whether a load or store is in MEM. */
  private memBusy(): boolean {
    const { v, mask } = this;
    for (let l = 0; l < this.width; l++) {
      const i = Stage.MEM * this.width + l;
      if (v.stageKind[i] === SlotKind.Instr && (this.flagsOf((v.stageId[i] ?? 0) & mask) & F_MEM) !== 0) {
        return true;
      }
    }
    return false;
  }

  /**
   * Fetch one instruction into IF lane `lane` with a BTB-like predecode: conditional branches use the 1-bit predictor,
   * jal is always predicted taken, jalr not taken. Returns true if the fetch group ends here (control instruction).
   */
  private fetchOne(lane: number): boolean {
    const { v, pool: p } = this;
    const id = v.nextId++;
    const s = id & this.mask;
    const pc = this.fetchPc;
    this.fetchInto(s, pc);
    p.decodeSlot(s);
    v.startRow(id, pc, p.word[s] ?? 0);
    const next = this.predictedNext(s, pc);
    p.predNext[s] = next;
    p.thread[s] = this.fetchThread;
    this.fetchPc = next;
    v.setInstr(Stage.IF * this.width + lane, id, pc);
    return (this.flagsOf(s) & F_CTRL) !== 0 || p.op[s] === OP_ECALL;
  }

  /** Where fetch goes after the instruction in slot `s`, at `pc`. */
  private predictedNext(s: number, pc: number): number {
    const f = this.flagsOf(s);
    const jumps = (f & F.Branch) === 0 ? (f & F.Jal) !== 0 : this.pred.predict(pc);
    return (pc + (jumps ? (this.pool.imm[s] ?? 0) : 4)) >>> 0;
  }
}
