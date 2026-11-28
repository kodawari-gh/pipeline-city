// Job log entries seen from far away: the summary line, the stall shares and the totals per kind of job.

import { phasesOf, WINDOW_COUNTERS } from './joblog.core';
import type * as joblogTypes from './joblog.core';
import { verdictOf } from './joblog.verdict';
import type * as verdictTypes from './joblog.verdict';

type JobLogEntry = joblogTypes.JobLogEntry;
type JobWindow = joblogTypes.JobWindow;
type Phases = joblogTypes.Phases;
type Verdict = verdictTypes.Verdict;

/** Totals over a list of entries for the summary line. */
export interface LogSummary {
  done: number;
  expired: number;
  declined: number;
  wait: number;
  queue: number;
  run: number;
  collect: number;
  late: number;
  slowest: JobLogEntry | null;
}

export function summarise(list: readonly JobLogEntry[]): LogSummary {
  const s: LogSummary = {
    done: 0,
    expired: 0,
    declined: 0,
    wait: 0,
    queue: 0,
    run: 0,
    collect: 0,
    late: 0,
    slowest: null,
  };
  for (const e of list) {
    if (e.contract) {
      continue; // contracts are counted by the contracts panel
    }
    if (e.outcome !== 'done') {
      if (e.outcome === 'expired' || e.outcome === 'declined') {
        s[e.outcome]++;
      }
      continue;
    }
    addDone(s, e);
  }
  return s;
}

function addDone(s: LogSummary, e: JobLogEntry): void {
  const p = phasesOf(e);
  s.done++;
  s.wait += p.wait;
  s.queue += p.queue;
  s.run += p.run;
  s.collect += p.collect;
  if (e.late) {
    s.late++;
  }
  if (!s.slowest || p.total > phasesOf(s.slowest).total) {
    s.slowest = e;
  }
}

/** The stall causes a run's cycles are spent on, as a share of its cycles, largest first. */
export function stallShares(w: JobWindow): { key: string; label: string; share: number }[] {
  const c = Math.max(1, w.cycles);
  return [
    { key: 'cache', label: 'Waiting on memory', share: w.stallCache / c },
    { key: 'flush', label: 'Mispredicted branches', share: w.stallFlush / c },
    { key: 'data', label: 'Waiting on earlier results', share: (w.stallLoad + w.stallData) / c },
    { key: 'struct', label: 'Memory port busy', share: w.stallStruct / c },
  ].toSorted((a, b) => b.share - a.share);
}

/** A group of jobs seen from far away: the average split of their time, the counters of their runs added up, and one reading of it. */
export interface Agg {
  n: number;
  late: number;
  wait: number;
  queue: number;
  run: number;
  collect: number;
  win?: JobWindow | undefined;
  verdict: Verdict;
}

type PhaseSplit = Omit<Phases, 'total'>;

/** The time of finished jobs added up, phase by phase. */
function phaseSum(done: readonly JobLogEntry[]): PhaseSplit {
  const sum: PhaseSplit = { wait: 0, queue: 0, run: 0, collect: 0 };
  for (const e of done) {
    const p = phasesOf(e);
    sum.wait += p.wait;
    sum.queue += p.queue;
    sum.run += p.run;
    sum.collect += p.collect;
  }
  return sum;
}

/** The counters of the CPU runs added up, or undefined without one. A card job's window is the host spinning: it would pollute the CPU stall bars. */
function windowSum(done: readonly JobLogEntry[]): JobWindow | undefined {
  let sum: JobWindow | undefined;
  for (const e of done) {
    if (e.win && !e.gpu) {
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- every window counter is a key, set to zero
      sum ??= Object.fromEntries(WINDOW_COUNTERS.map((k) => [k, 0])) as unknown as JobWindow;
      for (const k of WINDOW_COUNTERS) {
        sum[k] += e.win[k];
      }
    }
  }
  return sum;
}

/** The average job of a group as a log entry, so `verdictOf` can read it. */
function typicalEntry(avg: PhaseSplit, gpu: boolean, win: JobWindow | undefined): JobLogEntry {
  const ranAt = avg.wait + avg.queue;
  return {
    id: 0,
    type: '',
    scale: 1,
    outcome: 'done',
    arrival: 0,
    start: avg.wait,
    ran: ranAt,
    finish: ranAt + avg.run,
    end: ranAt + avg.run + avg.collect,
    deadline: 0,
    payout: 0,
    late: false,
    attempts: 1,
    os: 0,
    ...(gpu ? { gpu: true as const } : {}),
    ...(win ? { win } : {}),
  };
}

export function aggregate(list: readonly JobLogEntry[]): Agg {
  const done = list.filter((e) => e.outcome === 'done');
  const n = done.length;
  const sum = phaseSum(done);
  const win = windowSum(done);
  const m = Math.max(1, n);
  const avg = { wait: sum.wait / m, queue: sum.queue / m, run: sum.run / m, collect: sum.collect / m };
  const typical = typicalEntry(avg, n > 0 && done.every((e) => e.gpu), win);
  return {
    n,
    late: done.filter((e) => e.late).length,
    ...avg,
    ...(win ? { win } : {}),
    verdict: n
      ? verdictOf(typical)
      : { where: 'none', kind: 'none', tag: 'None', text: 'No finished job yet.', hint: '' },
  };
}

/** The same, per kind of job, with the kinds that took the most total time first; `lost` counts jobs of the kind that were taken back or declined. */
export interface KindAgg extends Agg {
  type: string;
  spent: number;
  lost: number;
}

export function byKind(all: readonly JobLogEntry[]): KindAgg[] {
  const list = all.filter((e) => !e.contract);
  return [...new Set(list.map((e) => e.type))]
    .map((type) => kindAgg(type, list))
    .toSorted((a, b) => b.spent - a.spent || b.lost - a.lost);
}

function kindAgg(type: string, list: readonly JobLogEntry[]): KindAgg {
  const of = list.filter((e) => e.type === type);
  const a = aggregate(of);
  const spent = (a.wait + a.queue + a.run + a.collect) * a.n;
  return Object.assign(a, { type, spent, lost: of.filter((e) => e.outcome !== 'done').length });
}
