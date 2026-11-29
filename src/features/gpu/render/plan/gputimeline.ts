import type { GpuStep } from '../../sim/isa/ref';
import { must } from '../../sim/must';

interface Timed {
  step: GpuStep;
  t0: number;
  dur: number;
}

const startOf = (s: GpuStep | undefined): number => must(s?.startCycle, 'start cycle');

/** A window on the card's clock: starts from `startCycle` when every instruction has one, else one after the other. */
export function timeline(steps: GpuStep[]): { items: Timed[]; total: number } {
  const timed = steps.length > 0 && steps.every((s) => s.startCycle !== undefined);
  const base = timed ? startOf(steps[0]) : 0;
  let at = 0,
    total = 0;
  const items = steps.map((step): Timed => {
    const dur = Math.max(1, step.cost),
      t0 = timed ? Math.max(0, startOf(step) - base) : at;
    at += dur;
    total = Math.max(total, t0 + dur);
    return { step, t0, dur };
  });
  return { items, total };
}
