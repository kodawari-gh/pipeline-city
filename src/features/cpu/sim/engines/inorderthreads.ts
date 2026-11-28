// The in-order engine (the chain is listed in inorderstate.ts). This file: the threads of a core, their load misses and
// the switches between them.

import type { Core } from '../core';
import { InOrderState, MAX_THREADS } from './inorderstate';
import { F, OP_ECALL, OP_IRET } from './ops';
import { St } from './pool';
import { Cause, Counter, SlotKind, Stage, StageCode } from './view';

/** Cycles a thread may keep the pipeline while another could run: a thread that waits for a lock never misses, so without a limit the one that holds it would never run again. */
const THREAD_TIMEOUT = 24;

export abstract class InOrderThreads extends InOrderState {
  get waiting(): boolean {
    return this.cores.some((_, t) => this.missOn[t] !== 0);
  }

  addThread(core: Core): void {
    if (this.width !== 1) {
      throw new RangeError('threads need the scalar in-order pipeline');
    }
    if (this.cores.length >= MAX_THREADS) {
      throw new RangeError(`at most ${MAX_THREADS} threads on a core`);
    }
    this.resume[this.cores.length] = core.entry;
    this.cores.push(core);
  }

  private ready(t: number): boolean {
    return this.missOn[t] === 0 && this.tHalted[t] === 0 && this.cores[t]?.intc.parked === false;
  }

  /** The first thread after `from` (`from` itself last) that can run, or -1. */
  private pickNext(from: number): number {
    const n = this.cores.length;
    for (let i = 1; i <= n; i++) {
      const t = (from + i) % n;
      if (this.ready(t)) {
        return t;
      }
    }
    return -1;
  }

  /** Fetch for thread `t` from where it left off (its pc is in `resume`; the caller saved the old thread's). */
  private switchFetch(t: number): void {
    if (t !== this.fetchThread) {
      this.bump(Counter.ThreadSwitches);
    }
    this.fetchThread = t;
    this.fetchIdle = false;
    this.fetchPc = this.resume[t] ?? 0;
    this.fetchStopped = false;
    this.want = -1;
    this.runLen = 0;
    this.resetFetchWait();
  }

  switchTo(core: Core): boolean {
    const t = this.cores.indexOf(core);
    if (t === -1) {
      return false;
    }
    if (t === this.fetchThread && !this.fetchIdle) {
      return true;
    }
    if (this.ready(t)) {
      this.want = t;
    }
    return false;
  }

  yieldThread(): void {
    const ft = this.fetchThread;
    this.resume[ft] = this.fetchPc;
    this.leave(ft);
  }

  /** Fetch for the next thread after `from` that can run, or idle. */
  private leave(from: number): void {
    const n = this.pickNext(from);
    if (n >= 0) {
      this.switchFetch(n);
    } else {
      this.fetchIdle = true;
    }
  }

  /** Per cycle, before the stages: outstanding misses count down and land; a wanted switch happens once the pipeline is empty; an idle core finds a thread. */
  protected threadTick(): void {
    this.tickMisses();
    this.switchWanted();
    this.rotate();
  }

  private tickMisses(): void {
    for (let t = 0; t < this.cores.length; t++) {
      if (this.missOn[t] === 0) {
        continue;
      }
      const wait = this.missWait[t] ?? 0;
      if (wait > 0) {
        this.missWait[t] = wait - 1;
      } else {
        this.completeMiss(t);
      }
    }
  }

  /** A wanted switch happens once the pipeline is empty. */
  private switchWanted(): void {
    if (this.want < 0 || !this.drained) {
      return;
    }
    if (!this.fetchIdle) {
      this.resume[this.fetchThread] = this.fetchPc;
    }
    if (this.ready(this.want)) {
      this.switchFetch(this.want);
    }
    this.want = -1;
  }

  /** An idle core finds a thread; a thread that had the pipeline too long gives way to one that could run. */
  private rotate(): void {
    if (this.fetchIdle) {
      const idleNext = this.pickNext(this.fetchThread);
      if (idleNext >= 0) {
        this.switchFetch(idleNext);
      }
      return;
    }
    this.runLen++;
    if (this.runLen <= THREAD_TIMEOUT || this.want >= 0) {
      return;
    }
    const n = this.pickNext(this.fetchThread);
    if (n >= 0 && n !== this.fetchThread) {
      this.want = n;
    } else {
      this.runLen = 0;
    }
  }

  /** The miss of thread `t` ends: the line fills, the load writes its register and retires, the thread can run again. */
  private completeMiss(t: number): void {
    this.useThread(t);
    const addr = this.missAddr[t] ?? 0;
    const op = this.missOp[t] ?? 0;
    const rd = this.missRd[t] ?? 0;
    const id = this.missId[t] ?? 0;
    this.dFill(addr);
    if (rd !== 0) {
      this.writeReg(rd, this.load(op, addr));
    }
    this.v.mark(id, StageCode.W);
    this.retire(id, op);
    this.missOn[t] = 0;
  }

  /**
   * The load of slot `s` missed in MEM. If another thread could run, move it to its thread's miss buffer, squash the thread's younger instructions and
   * switch fetch to the other thread; true when it did (the load has left MEM). False: the miss freezes the pipeline as usual.
   */
  protected tryBuffer(s: number): boolean {
    const t = this.pool.thread[s] ?? 0;
    if (!this.mayBuffer(s, t)) {
      return false;
    }
    this.holdMiss(s, t);
    this.flushThread(t);
    if (this.fetchThread === t && !this.fetchIdle) {
      this.leave(t);
      this.v.setBubble(Stage.IF, Cause.Switch);
      this.bump(Counter.StallSwitch, 2);
    }
    this.v.clearStage(Stage.MEM);
    return true;
  }

  /** Is slot `s` a load that missed and may leave MEM, with another thread to run meanwhile? */
  private mayBuffer(s: number, t: number): boolean {
    const f = this.flagsOf(s);
    if ((f & F.Load) === 0 || (f & F.Amo) !== 0 || ((this.pool.state[s] ?? 0) & St.Missing) === 0) {
      return false;
    }
    return this.otherCanRun(t) && !this.actedAtEx(t);
  }

  /** Whether the thread's instruction in EX already acted at EX: it cannot be taken back. */
  private actedAtEx(t: number): boolean {
    const { v, pool: p, mask } = this;
    if (v.stageKind[Stage.EX] !== SlotKind.Instr) {
      return false;
    }
    const s = (v.stageId[Stage.EX] ?? 0) & mask;
    const op = p.op[s];
    return p.thread[s] === t && (op === OP_IRET || op === OP_ECALL);
  }

  /** Move the missed load of slot `s` into the miss buffer of thread `t`; the thread resumes after it. */
  private holdMiss(s: number, t: number): void {
    const p = this.pool;
    this.missOn[t] = 1;
    this.missWait[t] = p.wait[s] ?? 0;
    this.missAddr[t] = p.addr[s] ?? 0;
    this.missOp[t] = p.op[s] ?? 0;
    this.missRd[t] = p.rd[s] ?? 0;
    this.missId[t] = this.v.stageId[Stage.MEM] ?? 0;
    this.resume[t] = ((p.pc[s] ?? 0) + 4) >>> 0;
  }

  /** True when a thread other than `t` is neither halted nor parked. */
  private otherCanRun(t: number): boolean {
    return this.cores.some((c, u) => u !== t && this.tHalted[u] === 0 && !c.intc.parked);
  }

  /** Squash thread `t`'s instructions in EX, ID and IF (the ones younger than its missed load). */
  private flushThread(t: number): void {
    const { v, pool: p, mask } = this;
    // Threads run on the scalar pipeline only: a stage is its own latch index.
    for (const st of [Stage.EX, Stage.ID, Stage.IF]) {
      if (v.stageKind[st] === SlotKind.Instr && p.thread[(v.stageId[st] ?? 0) & mask] === t) {
        this.kill(st);
      }
    }
  }

  /** The ecall of thread `t` retired: the thread is done; the core halts when all are, else fetch goes to one that can run. */
  protected endThread(t: number): void {
    this.tHalted[t] = 1;
    this.fetchStopped = false;
    // A parked thread has nothing left to run.
    if (this.cores.every((c, u) => this.tHalted[u] !== 0 || c.intc.parked)) {
      this.isHalted = true;
      return;
    }
    if (this.fetchThread === t && !this.fetchIdle) {
      this.leave(t);
    }
  }
}
