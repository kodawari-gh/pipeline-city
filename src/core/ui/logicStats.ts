// The stats of the machine: stalls, CPI and IPC, cache hits, and the heat, power and clock levels (logic.ts).

import type { DeviceSnap } from '../../worker/game/game';
import { specs } from './logicDeps';
import type { Level } from './logicFormat';

// ---- stats ----

const STALL_CAUSES: { key: string; label: string; hint: string }[] = [
  { key: 'stallData', label: 'Waiting on data', hint: 'An instruction waited for an earlier result.' },
  { key: 'stallLoad', label: 'Load-use', hint: 'An instruction needed a value that was still being loaded.' },
  { key: 'stallFlush', label: 'Flush', hint: 'Wrong-path instructions thrown away after a mispredicted branch.' },
  { key: 'stallStruct', label: 'Structural', hint: 'Two stages wanted the memory port at once.' },
  { key: 'stallCache', label: 'Cache miss', hint: 'Pipeline frozen while memory answered a cache miss.' },
];

export function stallsByCause(
  counters: Record<string, number>,
): { key: string; label: string; hint: string; value: number }[] {
  return STALL_CAUSES.map((c) => ({ ...c, value: counters[c.key] ?? 0 }));
}

export const totalStalls = (counters: Record<string, number>): number =>
  STALL_CAUSES.reduce((a, c) => a + (counters[c.key] ?? 0), 0);

export function cpiIpc(counters: Record<string, number>): { cpi: number; ipc: number } | null {
  const cyc = counters['cycles'] ?? 0;
  const ret = counters['retired'] ?? 0;
  if (cyc <= 0 || ret <= 0) {
    return null;
  }
  return { cpi: cyc / ret, ipc: ret / cyc };
}

export function cacheHitRate(counters: Record<string, number>): number | null {
  const h = counters['cacheHits'] ?? 0;
  const m = counters['cacheMisses'] ?? 0;
  return h + m > 0 ? h / (h + m) : null;
}

/** Temperature level from the device's own thermal spec. */
export function tempLevel(tempC: number, spec: specs.DeviceSpec | undefined): Level {
  if (!spec) {
    return 'ok';
  }
  const { throttleC, unstableC } = spec.thermal;
  if (tempC >= unstableC) {
    return 'bad';
  }
  if (tempC >= throttleC - 5) {
    return 'warn';
  }
  return 'ok';
}

export function powerLevel(totalW: number, budgetW: number): Level {
  if (budgetW <= 0) {
    return 'bad';
  }
  const r = totalW / budgetW;
  if (r > 1) {
    return 'bad';
  }
  return r > 0.85 ? 'warn' : 'ok';
}

/** Live warning under the clock control, or null. */
export function clockWarning(cpu: DeviceSnap | undefined): { level: Level; text: string } | null {
  if (!cpu) {
    return null;
  }
  if (cpu.burnt) {
    return { level: 'bad', text: 'Processor is burnt out. Replace it.' };
  }
  const spec = specs.getSpec(cpu.spec);
  if (!spec) {
    return null;
  }
  const { throttleC, unstableC } = spec.thermal;
  if (cpu.unstable || cpu.tempC >= unstableC) {
    return { level: 'bad', text: 'Unstable: errors are restarting requests. Cool it or slow down.' };
  }
  if (cpu.throttle < 1) {
    return { level: 'warn', text: 'Throttling: too hot, running slower than asked.' };
  }
  if (cpu.tempC >= throttleC - 5) {
    return { level: 'warn', text: 'Getting close to throttling.' };
  }
  return null;
}
