// Recent activity (for the stats sparkline). `state.ts` re-exports it.

import { effect, signal } from '@preact/signals';
import { snapshot } from '../../app/store';
import * as logic from './logic';

export interface Sample {
  tick: number;
  retired: number;
  stalls: number;
}
export const history = signal<Sample[]>([]);
let lastSample: Sample | null = null;
const HISTORY_LEN = 60;

effect(() => {
  const s = snapshot.value;
  if (!s) {
    lastSample = null;
    return;
  }
  const retired = s.counters['retired'] ?? 0;
  const stalls = logic.totalStalls(s.counters);
  if (lastSample && s.baseTick === lastSample.tick) {
    return;
  }
  // Counters restart with each attempt: a drop means a new engine, so count from zero.
  const dr = lastSample && retired >= lastSample.retired ? retired - lastSample.retired : retired;
  const ds = lastSample && stalls >= lastSample.stalls ? stalls - lastSample.stalls : stalls;
  lastSample = { tick: s.baseTick, retired, stalls };
  history.value = [...history.value, { tick: s.baseTick, retired: dr, stalls: ds }].slice(-HISTORY_LEN);
});
