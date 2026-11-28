// The job log: one record per job that ended (finished, taken back by its client, or declined), with where its time went and what the
// machine was doing meanwhile (docs/JOBS.md "The log"). Pure data and small helpers; the sim keeps the list and the UI draws it.
// The records and phases are in `joblog.core.ts`, the reading of one entry in `joblog.verdict.ts`, the totals in `joblog.totals.ts`.

export { JOB_LOG_CAP, livePhases, phasesOf, windowOf } from './joblog.core';
export type { JobLogEntry, JobOutcome, JobWindow, Phases } from './joblog.core';
export { liveVerdict, verdictOf } from './joblog.verdict';
export type { Verdict, VerdictKind } from './joblog.verdict';
export { aggregate, byKind, stallShares, summarise } from './joblog.totals';
export type { Agg } from './joblog.totals';
