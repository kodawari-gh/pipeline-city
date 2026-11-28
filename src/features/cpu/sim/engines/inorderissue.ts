// The in-order engine (the chain is listed in inorderstate.ts). This file: the issue from ID and the shift of the
// stages, with the hazard rules and the rules for a bundle.

import { InOrderBack } from './inorderback';
import { F_CTRL } from './inorderstate';
import { F, F_MEM, OP_ECALL, OP_IRET } from './ops';
import { CAUSE_COUNTER, Cause, Counter, SlotKind, Stage } from './view';

/** What leaves ID in a cycle. */
interface Issue {
  /** Lanes that go to EX. */
  n: number;
  /** Why the first lane could not go (a `Cause`), or Cause.None. */
  why: number;
  /** Instructions ID held. */
  held: number;
}

export abstract class InOrderIssue extends InOrderBack {
  /** The shift of the cycle: ID issues, every stage moves up, and what is left in ID and IF is marked stalled. */
  protected advance(): void {
    const { v } = this;
    const bubble = v.stageKind[Stage.ID * this.width] === SlotKind.Bubble;
    // A bubble in ID goes on to EX as it is.
    const issued: Issue = bubble ? { n: 1, why: Cause.None, held: 0 } : this.issue();
    this.shiftBack();
    this.enterEx(issued);
    const rest = bubble ? 0 : issued.held - issued.n;
    this.keepInId(issued.n, rest);
    this.refillId(rest);
    const iff = Stage.IF * this.width;
    for (let l = 0; l < this.width; l++) {
      if (v.stageKind[iff + l] !== SlotKind.Empty) {
        v.stageStalled[iff + l] = 1;
      }
    }
  }

  /** ID: hazard check and issue, in program order. */
  private issue(): Issue {
    const { v, mask } = this;
    let n = 0;
    let why: number = Cause.None;
    let held = 0;
    for (let l = 0; l < this.width; l++) {
      const i = Stage.ID * this.width + l;
      if (v.stageKind[i] !== SlotKind.Instr) {
        break;
      }
      held++;
      if (l !== n) {
        continue; // stopped issuing; just count
      }
      const s = (v.stageId[i] ?? 0) & mask;
      const h = this.hazard(s);
      if (h !== Cause.None) {
        why = h;
      } else if (l > 0 && !this.canPair(s, l)) {
        this.bump(Counter.PairBreaks);
      } else {
        n++;
      }
    }
    if (n >= 2) {
      this.bump(Counter.DualIssues);
    }
    return { n, why, held };
  }

  /** Why the instruction in slot `s` cannot issue yet (a `Cause`), or Cause.None. */
  private hazard(s: number): number {
    const p = this.pool;
    const f = this.flagsOf(s);
    const first = (f & F.Rs1) === 0 ? Cause.None : this.waitsFor(p.rs1[s] ?? 0);
    if (first !== Cause.None) {
      return first;
    }
    return (f & F.Rs2) === 0 ? Cause.None : this.waitsFor(p.rs2[s] ?? 0);
  }

  /** Why a read of register `r` has to wait: for a load just ahead (forwarding on), or for any writer not yet in WB (off). */
  private waitsFor(r: number): number {
    if (r === 0) {
      return Cause.None;
    }
    if (this.options.forwarding) {
      return this.writerIn(Stage.EX, r, F.Load) ? Cause.Load : Cause.None;
    }
    return this.writerIn(Stage.EX, r) || this.writerIn(Stage.MEM, r) ? Cause.Data : Cause.None;
  }

  /** Whether a lane of `stage` holds an instruction that writes register `r` (and has the flags `need` too). */
  private writerIn(stage: number, r: number, need = 0): boolean {
    const { v, mask } = this;
    for (let l = 0; l < this.width; l++) {
      const i = stage * this.width + l;
      if (v.stageKind[i] !== SlotKind.Instr) {
        continue;
      }
      const s = (v.stageId[i] ?? 0) & mask;
      const f = this.flagsOf(s);
      if ((f & F.Writes) !== 0 && (f & need) === need && this.pool.rd[s] === r) {
        return true;
      }
    }
    return false;
  }

  /** Whether the instruction in slot `s` (ID lane `lane`) can issue in the same bundle as the lanes before it. */
  private canPair(s: number, lane: number): boolean {
    if (this.pool.op[s] === OP_IRET) {
      return false; // reads EPC in EX: an older store to it must have reached memory first
    }
    for (let q = 0; q < lane; q++) {
      const e = (this.v.stageId[Stage.ID * this.width + q] ?? 0) & this.mask;
      if (this.blocks(e, s)) {
        return false;
      }
    }
    return true;
  }

  /** Whether the earlier instruction in slot `e` keeps the one in slot `s` out of its bundle. */
  private blocks(e: number, s: number): boolean {
    const p = this.pool;
    const fe = this.flagsOf(e);
    if ((fe & F_CTRL) !== 0 || p.op[e] === OP_ECALL) {
      return true;
    }
    if ((fe & F_MEM) !== 0 && (this.flagsOf(s) & F_MEM) !== 0) {
      return true;
    }
    const rd = p.rd[e] ?? 0;
    return (fe & F.Writes) !== 0 && rd !== 0 && this.touches(s, rd);
  }

  /** Whether the instruction in slot `s` reads or writes register `r`. */
  private touches(s: number, r: number): boolean {
    const p = this.pool;
    const f = this.flagsOf(s);
    return (
      ((f & F.Rs1) !== 0 && p.rs1[s] === r) ||
      ((f & F.Rs2) !== 0 && p.rs2[s] === r) ||
      ((f & F.Writes) !== 0 && p.rd[s] === r)
    );
  }

  /** WB <- MEM <- EX. */
  private shiftBack(): void {
    const { v, width: w } = this;
    for (let l = 0; l < w; l++) {
      v.moveStage(Stage.WB * w + l, Stage.MEM * w + l);
      v.moveStage(Stage.MEM * w + l, Stage.EX * w + l);
    }
  }

  /** EX takes the lanes that issued; when none could, a bubble that says why. */
  private enterEx({ n, why, held }: Issue): void {
    const { v, width: w } = this;
    for (let l = 0; l < w; l++) {
      if (l < n) {
        v.moveStage(Stage.EX * w + l, Stage.ID * w + l);
      } else {
        v.clearStage(Stage.EX * w + l);
      }
    }
    if (n === 0 && held > 0 && why !== Cause.None) {
      v.setBubble(Stage.EX * w, why);
      this.bump(CAUSE_COUNTER[why] ?? 0);
    }
  }

  /** The `rest` instructions that stay in ID (behind the `n` that issued) move to the front and are stalled. */
  private keepInId(n: number, rest: number): void {
    const { v } = this;
    const id = Stage.ID * this.width;
    for (let l = 0; l < rest; l++) {
      v.moveStage(id + l, id + n + l);
      v.stageStalled[id + l] = 1;
    }
    for (let l = rest; l < this.width; l++) {
      v.clearStage(id + l);
    }
  }

  /** IF refills ID behind the `rest` instructions that stayed. */
  private refillId(rest: number): void {
    const { v, width: w } = this;
    const id = Stage.ID * w;
    const iff = Stage.IF * w;
    if (v.stageKind[iff] === SlotKind.Bubble) {
      if (rest === 0) {
        v.moveStage(id, iff);
        v.clearStage(iff);
      }
      return;
    }
    let fetched = 0;
    while (fetched < w && v.stageKind[iff + fetched] === SlotKind.Instr) {
      fetched++;
    }
    const moved = Math.min(w - rest, fetched);
    for (let l = 0; l < moved; l++) {
      v.moveStage(id + rest + l, iff + l);
    }
    for (let l = 0; l < w; l++) {
      if (l + moved < w) {
        v.moveStage(iff + l, iff + l + moved);
      } else {
        v.clearStage(iff + l);
      }
    }
  }
}
