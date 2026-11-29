// The memory system behind the L1 caches: the shared L2 and the DRAM controller (docs/MULTICORE.md section 2). It answers "what does a miss at this
// address cost". An engine builds its own from its settings (a single-core CPU, every timing as before); a multicore Machine builds one and hands it
// to every engine, so the cores share one L2 and one set of banks. Events and counters go to the asking engine's log and view.

import { DataCache } from '../../cpu/sim/engines/cache';
import { Ev, Which } from '../../cpu/sim/engines/events';
import type * as eventsTypes from '../../cpu/sim/engines/events';
import { Dram } from './dram';
import type * as dramTypes from './dram';
import { Counter } from '../../cpu/sim/engines/view';

export interface MemSettings {
  /** Bytes per line (the L1 line size). */
  lineBytes: number;
  /** Cycles a miss that reaches RAM costs when there is no DRAM: the flat penalty. */
  missPenalty: number;
  /** L2 lines (power of two, 4-way); 0: none. */
  l2Lines: number;
  /** Cycles an L1 miss that hits the L2 costs. */
  l2Penalty: number;
  dram?: dramTypes.DramSettings | undefined;
}

/** What the memory system needs of a core to apply the coherence rule: its L1 caches, and where to count and log what happens to them. */
export interface CoreCaches {
  readonly cache: DataCache;
  readonly icache: DataCache | null;
  readonly counters: Float64Array;
  readonly events: eventsTypes.EventLog;
}

/** Who asks for a miss: the counters and the log of the asking engine, and the cycle to stamp its events with (the lookup's cycle when omitted). */
export interface Asker {
  counters: Float64Array;
  events: eventsTypes.EventLog;
  logCycle?: number;
}

/** Add to a counter of the view. */
const bump = (counters: Float64Array, i: number, by = 1): void => {
  counters[i] = (counters[i] ?? 0) + by;
};

export class MemSystem {
  readonly l2: DataCache | null;
  readonly l2Penalty: number;
  readonly dram: Dram | null;
  readonly missPenalty: number;
  /**
   * Shared by several cores (set by the Machine): the L2 takes one lookup per cycle, queued, and a store drops the line from the other cores' L1 caches.
   * Off for an engine's own system, so a single core's timings are exactly as before.
   */
  shared = false;
  /** The machine's CPU cycle number: the time base of a shared system (cores' own cycle counts differ when one is stalled). */
  now = 0;
  /** L2 lookups through the port, in total. */
  portBusy = 0;
  /** The first cycle the L2 port is free. */
  private portFree = 0;
  private readonly cores: CoreCaches[] = [];

  constructor(s: MemSettings) {
    this.missPenalty = s.missPenalty;
    this.l2 = s.l2Lines
      ? new DataCache({
          lines: s.l2Lines,
          lineBytes: s.lineBytes,
          missPenalty: s.missPenalty,
          ways: Math.min(4, s.l2Lines),
        })
      : null;
    this.l2Penalty = s.l2Penalty;
    this.dram = s.dram ? new Dram(s.dram) : null;
    if (!Number.isInteger(this.l2Penalty) || this.l2Penalty < 0) {
      throw new RangeError('l2Penalty must be an integer >= 0');
    }
  }

  /** Cold L2 and closed rows, no cores joined. */
  reset(): void {
    this.l2?.invalidate();
    this.dram?.reset();
    this.now = 0;
    this.portBusy = 0;
    this.portFree = 0;
    this.cores.length = 0;
  }

  /** Drop every L2 line. */
  invalidate(): void {
    this.l2?.invalidate();
  }

  /** A core's caches take part in the coherence rule (an engine calls this from its reset when the system is shared). */
  join(core: CoreCaches): void {
    const i = this.cores.findIndex((c) => c.counters === core.counters);
    if (i === -1) {
      this.cores.push(core);
    } else {
      this.cores[i] = core;
    }
  }

  /**
   * Cycles a miss of an L1 cache costs at `cycle`: the L2's hit time if the line is in it, else the full RAM cost (and the line goes into the L2).
   * The L2 and DRAM events are logged to `by.events` (stamped `by.logCycle`, else `cycle`) and counted in `by.counters` (the asking engine's). On a
   * shared system the lookup also waits for the L2 port, one lookup per cycle; the wait is part of the cost and counts in `StallL2Port`.
   */
  missCost(addr: number, cycle: number, by: Asker): number {
    const { counters, events, logCycle = cycle } = by;
    const asker = { counters, events, logCycle };
    const { l2 } = this;
    if (!l2) {
      return this.ramCost(addr, cycle, asker);
    }
    let wait = 0;
    if (this.shared) {
      const start = Math.max(cycle, this.portFree);
      wait = start - cycle;
      this.portFree = start + 1;
      this.portBusy++;
      bump(counters, Counter.L2PortBusy);
      bump(counters, Counter.StallL2Port, wait);
    }
    if (l2.hit(addr)) {
      bump(counters, Counter.L2Hits);
      events.record({ cycle: logCycle, kind: Ev.Hit, a: Which.L2, b: l2.lastSlot, c: addr >>> l2.lineShift, d: 0 });
      return wait + this.l2Penalty;
    }
    bump(counters, Counter.L2Misses);
    l2.fill(addr);
    events.record({
      cycle: logCycle,
      kind: Ev.Fill,
      a: Which.L2,
      b: l2.lastSlot,
      c: addr >>> l2.lineShift,
      d: l2.lastEvicted,
    });
    return wait + this.ramCost(addr, cycle + wait, asker);
  }

  /**
   * The invalidate-on-write rule (docs/MULTICORE.md section 3): a store (or atomic) by `writer` landed in RAM at `addr`, so every other core drops
   * the line from its L1 D and L1 I if it has it. The L2 is shared and keeps it. The next load there misses and pays the L2 cost.
   */
  storeLanded(writer: CoreCaches, addr: number, logCycle: number): void {
    const from = this.cores.indexOf(writer);
    for (const c of this.cores) {
      if (c === writer) {
        continue;
      }
      if (c.cache.drop(addr)) {
        bump(c.counters, Counter.CoherenceInvals);
        c.events.record({
          cycle: logCycle,
          kind: Ev.Inval,
          a: Which.D,
          b: c.cache.lastSlot,
          c: addr >>> c.cache.lineShift,
          d: from,
        });
      }
      const ic = c.icache;
      if (ic && ic.drop(addr)) {
        bump(c.counters, Counter.CoherenceInvals);
        c.events.record({
          cycle: logCycle,
          kind: Ev.Inval,
          a: Which.I,
          b: ic.lastSlot,
          c: addr >>> ic.lineShift,
          d: from,
        });
      }
    }
  }

  /** What reaching RAM costs: the flat penalty, or the DRAM's answer (a row hit, an activate, a conflict), which is logged for the die. */
  private ramCost(addr: number, cycle: number, { counters, events, logCycle }: Required<Asker>): number {
    const d = this.dram;
    if (!d) {
      return this.missPenalty;
    }
    const a = d.access(addr, cycle, ({ cycle: cyc, bank, row, prev, outcome }) => {
      events.record({ cycle: this.shared ? logCycle : cyc, kind: Ev.Row, a: bank, b: row, c: prev, d: outcome });
    });
    const rowCounters = [Counter.RowHits, Counter.RowEmpty];
    bump(counters, rowCounters[a.outcome] ?? Counter.RowConflicts);
    return a.cycles;
  }
}
