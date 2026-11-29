// State the Trace panel's parts share: the line buffer, the filters, and the stepping of the paused machine.
import { signal } from '@preact/signals';
import { setSpeed, speed, stepCycles, stepGpu, stepTick } from '@/app/store';
import { scrubCursor, scrubRange, scrubTarget } from '@/app/scrub';
import { TraceBuffer } from './trace';
import type * as traceTypes from './trace';

export const buffer = new TraceBuffer(500);
/** Counts the changes of the buffer, so the panel renders again. */
export const rev = signal(0);
export const gpuShown = signal<Set<traceTypes.GpuGroup>>(
  new Set<traceTypes.GpuGroup>(['launch', 'mask', 'mem', 'reg', 'sched']),
);
/** The card's side shows the kernel in its memory instead of the steps. */
export const kernelShown = signal(false);
export const shown = signal<Set<traceTypes.TraceGroup>>(new Set<traceTypes.TraceGroup>(['os', 'tlb', 'dram']));

/** The set with `id` switched on or off. */
export const toggled = <T>(set: ReadonlySet<T>, id: T): Set<T> => {
  const n = new Set(set);
  if (!n.delete(id)) {
    n.add(id);
  }
  return n;
};

/** Pause the game and let the die follow the machine (the sim only steps a paused game). */
const pauseToStep = () => {
  if (speed.value !== 0) {
    setSpeed(0);
  }
  scrubCursor.value = null;
};
export const stepBy = (cycles: number): void => {
  pauseToStep();
  const t = scrubTarget.peek();
  if (t === 'cpu') {
    stepCycles(cycles);
  } else {
    stepGpu(t.slice(4), cycles);
  }
};
export const stepOneTick = (): void => {
  pauseToStep();
  stepTick();
};
/** Move the paused die to a cycle of its history (clamped to what it holds). */
export const goTo = (c: number): void => {
  const r = scrubRange.peek();
  if (!r) {
    return;
  }
  scrubCursor.value = Math.max(r.lo, Math.min(r.hi, Math.round(c)));
};
