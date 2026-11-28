// The state of the die's outer layer (`uncore.ts` paints it): the machine's readings from a snapshot, and the accesses that are still fading on each block.

import type { Snapshot } from '@/worker/protocol';

/** Where an access of a core goes once it leaves the cores: `l2` the shared cache, `mc` the DIMM bus, `pcie` a card, `nvme` a drive, `dmi` the chipset (and what hangs off it), `usb`, `display`. */
export type UncoreUnit = 'l2' | 'mc' | 'pcie' | 'nvme' | 'dmi' | 'usb' | 'display';

/** The machine's readings the painters need, from one snapshot. */
export interface UncoreInput {
  /** Power drawn and its budget, whether the machine is off, whether the breaker tripped. */
  loadW: number;
  budgetW: number;
  off: boolean;
  tripped: boolean;
  /** The CPU's temperature, whether it throttles. */
  tempC: number;
  throttle: boolean;
  /** The CPU's clock against its top clock (null: fixed). */
  clock: number;
  clockMax: number;
  /** The cores' cumulative counters: lines another core's store dropped, and cycles waited for the shared L2 port. */
  coherence: number;
  l2Wait: number;
}

export function uncoreInput(s: Snapshot | null): UncoreInput | null {
  if (!s) {
    return null;
  }
  const cpu = s.devices.find((d) => d.kind === 'cpu');
  const st = s.cores?.stats ?? [];
  return {
    loadW: s.power.totalW,
    budgetW: Math.max(1, s.power.budgetW),
    off: s.power.off,
    tripped: s.power.tripped,
    tempC: cpu?.tempC ?? 25,
    throttle: (cpu?.throttle ?? 0) > 0,
    clock: s.cpuClock?.value ?? 1,
    clockMax: s.cpuClock?.max ?? 1,
    coherence: st.reduce((n, c) => n + c.coherence, 0),
    l2Wait: st.reduce((n, c) => n + c.l2Wait, 0),
  };
}

interface Hit {
  t: number;
  write: boolean;
  seed: number;
}
/** How long a hit stays on the picture (ms). */
const LIFE: Record<UncoreUnit, number> = {
  l2: 900,
  mc: 700,
  pcie: 900,
  nvme: 1100,
  dmi: 900,
  usb: 1200,
  display: 1500,
};
const MAX_HITS = 24;

/** The share of a hit left (1 at the instant, 0 when it is gone). */
export const fresh = (h: Hit, unit: UncoreUnit, now: number): number => Math.max(0, 1 - (now - h.t) / LIFE[unit]);

export class UncoreState {
  private readonly hits = new Map<UncoreUnit, Hit[]>();
  protected input: UncoreInput | null = null;
  private coh = -1;
  protected cohAt = -1e9;
  private wait = -1;
  protected waitAt = -1e9;

  clear(): void {
    this.hits.clear();
    this.input = null;
    this.coh = -1;
    this.wait = -1;
    this.cohAt = -1e9;
    this.waitAt = -1e9;
  }

  /** A core's access reached `unit` (game ms `now`); `addr` picks the line or lane it lands on. */
  touch(unit: UncoreUnit, now: number, { write, addr = 0 }: { write: boolean; addr?: number }): void {
    const l = this.hits.get(unit) ?? [];
    l.push({ t: now, write, seed: addr >>> 0 });
    if (l.length > MAX_HITS) {
      l.shift();
    }
    this.hits.set(unit, l);
  }

  set(input: UncoreInput | null, now: number): void {
    this.input = input;
    if (!input) {
      return;
    }
    if (this.coh >= 0 && input.coherence > this.coh) {
      this.cohAt = now;
    }
    if (this.wait >= 0 && input.l2Wait > this.wait) {
      this.waitAt = now;
    }
    this.coh = input.coherence;
    this.wait = input.l2Wait;
  }

  /** How busy `unit` is, 0..1: the sum of what its recent hits have left. */
  activity(unit: UncoreUnit, now: number): number {
    let a = 0;
    for (const h of this.hits.get(unit) ?? []) {
      a += fresh(h, unit, now);
    }
    return Math.min(1, a / 3);
  }

  protected live(unit: UncoreUnit, now: number): Hit[] {
    const l = this.hits.get(unit);
    if (!l) {
      return [];
    }
    const stale = l.findIndex((h) => fresh(h, unit, now) > 0);
    l.splice(0, stale === -1 ? l.length : stale);
    return l;
  }
}
