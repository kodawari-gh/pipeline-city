// Unpipelined engine: one instruction at a time through IF ID EX MEM WB (5 cycles each, plus cache-miss freezes in MEM).
// No prediction: branches resolve in EX with no penalty. Work happens as the instruction enters each stage:
// IF reads the word through the bus, ID decodes, EX reads registers and computes, MEM does the data access, WB writes back.

import { EngineBase } from './base';
import type { EngineSettings } from './contract';
import { F, OPF, OP_ECALL } from './ops';
import { POOL_MASK } from './pool';
import { Counter, Fate, Stage, StageCode } from './view';

export class UnpipelinedEngine extends EngineBase {
  private active = false;
  private stage = 0;
  private curId = 0;
  private memDone = true;
  /** No prediction: branches resolve in EX, so `flipPredictor` does nothing. */
  protected override readonly predicts = false;

  constructor(settings: EngineSettings = {}) {
    super(settings);
  }

  protected override onReset(): void {
    this.active = false;
    this.stage = 0;
    this.memDone = true;
  }

  /** Between instructions: idle, or the last one has retired (it retires on entering WB). */
  get drained(): boolean {
    return !this.active || this.stage === Stage.WB;
  }

  step(): void {
    if (this.isHalted) {
      return;
    }
    const { v } = this;
    this.cycleNo++;
    this.bump(Counter.Cycles);
    v.beginCycle(this.cycleNo);
    v.stageStalled.fill(0);
    if (this.active && this.stage === Stage.WB) {
      this.active = false; // retired on entry to WB
    }
    if (!this.active) {
      this.fetch();
    } else if (this.stage === Stage.MEM && !this.memDone) {
      this.memDone = this.memStep(this.curId & POOL_MASK);
    } else {
      this.stage++;
      this.enter(this.stage);
    }
    for (let s = 0; s < 5; s++) {
      v.clearStage(s);
    }
    const s = this.stage;
    v.setInstr(s, this.curId, this.pool.pc[this.curId & POOL_MASK] ?? 0);
    if (s === Stage.MEM && !this.memDone) {
      v.stageStalled[s] = 1;
    }
    v.mark(this.curId, s + 1);
  }

  /** A page fault: the instruction is dropped (it has done nothing), the OS takes over, and the next fetch comes from its handler. */
  private fault(s: number): void {
    this.takeFault(s);
    this.v.mark(this.curId, StageCode.Flushed);
    this.v.setFate(this.curId, Fate.Flushed);
    this.bump(Counter.FlushedInstrs);
    this.bump(Counter.Flushes);
    this.active = false;
  }

  private fetch(): void {
    const id = this.v.nextId++;
    const slot = id & POOL_MASK;
    this.curId = id;
    this.active = true;
    this.stage = Stage.IF;
    this.memDone = true;
    this.fetchInto(slot, this.fetchPc);
    this.v.startRow(id, this.fetchPc, this.pool.word[slot] ?? 0);
  }

  /** EX: read the registers and compute. A fault from fetch or from the access drops the instruction. */
  private ex(s: number): void {
    const p = this.pool;
    const f = OPF[p.op[s] ?? 0] ?? 0;
    if ((p.fault[s] ?? 0) !== 0) {
      this.fault(s);
      return;
    }
    p.a[s] = (f & F.Rs1) === 0 ? 0 : (this.regs[p.rs1[s] ?? 0] ?? 0);
    p.b[s] = (f & F.Rs2) === 0 ? 0 : (this.regs[p.rs2[s] ?? 0] ?? 0);
    const next = this.execute(s);
    if ((p.fault[s] ?? 0) !== 0) {
      this.fault(s);
      return;
    }
    if ((f & F.Branch) !== 0) {
      this.bump(Counter.Branches);
    }
    this.fetchPc = next;
  }

  private enter(stage: number): void {
    const p = this.pool;
    const s = this.curId & POOL_MASK;
    switch (stage) {
      case Stage.ID: {
        p.decodeSlot(s);
        break;
      }
      case Stage.EX: {
        this.ex(s);
        break;
      }
      case Stage.MEM: {
        this.memDone = this.memStep(s);
        break;
      }
      case Stage.WB: {
        const op = p.op[s] ?? 0;
        if (((OPF[op] ?? 0) & F.Writes) !== 0 && p.rd[s] !== 0) {
          this.writeReg(p.rd[s] ?? 0, p.res[s] ?? 0);
        }
        this.retire(this.curId, op);
        if (op === OP_ECALL) {
          this.isHalted = true;
        }
        break;
      }
      default: {
        break;
      }
    }
  }
}
