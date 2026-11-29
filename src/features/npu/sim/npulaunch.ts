import { GPU_HOP_TICKS, GpuFaultCode } from '@/core/sim/memmap';
import type { NpuCore } from './npucore';
import { copyLog, NPU_LOG } from './npusnap';
import type * as npusnap from './npusnap';

/** The launch's part of the card's view. */
type LaunchView = Pick<
  npusnap.NpuView,
  | 'phase'
  | 'busy'
  | 'error'
  | 'done'
  | 'fault'
  | 'cycles'
  | 'wait'
  | 'span'
  | 'run'
  | 'index'
  | 'stepWait'
  | 'stepSpan'
  | 'launches'
  | 'descriptors'
  | 'log'
>;

/** The command processor of the card: a launch crossing the link in, its descriptors one at a time (the port runs them), and the way back. */
export class NpuLaunch {
  phase: npusnap.NpuPhase = 'idle';
  error = false;
  done = false;
  fault: number = GpuFaultCode.None;
  cycles = 0;
  launches = 0;
  descriptors = 0;
  private wait = 0;
  private stall = 0;
  private next = 0;
  private seq = 0;
  private curCost = 0;
  private log: npusnap.NpuStep[] = [];

  /** Power-on reset: nothing is in flight. The totals are kept. */
  reset(): void {
    this.phase = 'idle';
    this.wait = 0;
    this.stall = 0;
    this.next = 0;
    this.cycles = 0;
    this.done = false;
    this.error = false;
    this.fault = GpuFaultCode.None;
    this.curCost = 0;
    this.log = [];
  }

  /** A CMD write the card cannot act on. */
  refuse(): void {
    this.error = true;
    this.fault = GpuFaultCode.BadLaunch;
  }

  start(): void {
    this.error = false;
    this.done = false;
    this.fault = GpuFaultCode.None;
    this.phase = 'in';
    this.wait = GPU_HOP_TICKS;
    this.launches++;
  }

  /** One tick of the launch over a list of `count` descriptors. Returns the index of the descriptor to run now, or null. */
  tick(core: NpuCore, count: number): number | null {
    if (this.phase === 'in') {
      if (--this.wait <= 0) {
        core.reset();
        this.next = 0;
        this.stall = 0;
        this.cycles = 0;
        this.phase = 'run';
      }
    } else if (this.phase === 'run') {
      return this.due(count);
    } else if (this.phase === 'out' && --this.wait <= 0) {
      this.phase = 'idle';
      this.done = true;
    }
    return null;
  }

  private due(count: number): number | null {
    if (this.stall > 0) {
      if (--this.stall === 0 && this.next >= count) {
        this.finish();
      }
      return null;
    }
    return this.next;
  }

  /** The descriptor due has run and costs `cost` ticks; the list holds `count`. */
  ran(cost: number, count: number): void {
    this.cycles += cost;
    this.stall = cost - 1;
    this.curCost = cost;
    this.next++;
    this.descriptors++;
    if (this.next >= count && this.stall === 0) {
      this.finish();
    }
  }

  /** The descriptor due has faulted: the launch ends with a kernel fault. */
  faulted(): void {
    this.next++;
    this.curCost = 1;
    this.error = true;
    this.fault = GpuFaultCode.Kernel;
    this.finish();
  }

  /** Keep a descriptor the card ran, or faulted on, in the log the board view replays. */
  note(
    core: NpuCore,
    step: Omit<npusnap.NpuStep, 'seq' | 'run' | 'reads' | 'writes' | 'acc'>,
    { reads, writes }: ReturnType<NpuCore['touched']>,
  ): void {
    this.log.push({ ...step, seq: ++this.seq, run: this.launches, reads, writes, acc: core.accNow() });
    if (this.log.length > NPU_LOG) {
      this.log.shift();
    }
  }

  private finish(): void {
    this.phase = 'out';
    this.wait = GPU_HOP_TICKS;
  }

  view(): LaunchView {
    const { phase } = this;
    const inRun = phase === 'run' || phase === 'out';
    return {
      phase,
      busy: phase !== 'idle',
      error: this.error,
      done: this.done,
      fault: this.fault,
      cycles: this.cycles,
      wait: this.wait,
      span: phase === 'in' || phase === 'out' ? GPU_HOP_TICKS : 0,
      run: this.launches,
      index: inRun ? this.next - 1 : -1,
      stepWait: phase === 'run' ? this.stall + 1 : 0,
      stepSpan: this.curCost,
      launches: this.launches,
      descriptors: this.descriptors,
      log: copyLog(this.log),
    };
  }
}
