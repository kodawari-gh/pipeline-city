// The settings of the out-of-order engine: their defaults and the limits each one must meet.

import type { EngineSettings } from './contract';

export interface OooSettings extends EngineSettings {
  /** Reorder buffer entries. Default 8. */
  robSize?: number;
  /** Scheduler (reservation station) entries. Default 6. */
  schedSize?: number;
  /** Fetch queue entries. Default 4. */
  fetchQueue?: number;
  /** Fetch / dispatch width. Default 2. */
  width?: number;
  /** Instructions that can commit per cycle. Default = width. Wider than `width` lets the ROB drain a backlog quickly. */
  commitWidth?: number;
  /** Threads the core can hold at once (full SMT, 1..`MAX_SMT_THREADS`): the pool and the view are sized for them. Default 1. */
  threads?: number;
}

/** Threads one out-of-order core can hold. */
export const MAX_SMT_THREADS = 2;

/** The sizes of one engine, with every default filled in. */
export interface OooSizes {
  readonly width: number;
  readonly commitWidth: number;
  readonly robSize: number;
  readonly schedSize: number;
  readonly fetchQueueSize: number;
  readonly threads: number;
}

function checkRange(n: number, [min, max]: readonly [number, number], message: string): void {
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new RangeError(message);
  }
}

function checkSizes(sizes: OooSizes): void {
  const { width, commitWidth, robSize, schedSize, fetchQueueSize, threads } = sizes;
  checkRange(width, [1, 4], 'width must be 1..4');
  checkRange(commitWidth, [1, 8], 'commitWidth must be 1..8');
  checkRange(robSize, [2, 256], 'robSize must be 2..256');
  checkRange(schedSize, [1, 128], 'schedSize must be 1..128');
  checkRange(fetchQueueSize, [width, 64], 'fetchQueue must be width..64');
  checkRange(threads, [1, MAX_SMT_THREADS], `threads must be 1..${MAX_SMT_THREADS}`);
  if (threads > 1 && (robSize < 2 * threads || fetchQueueSize < width * threads)) {
    throw new RangeError('the ROB and the fetch queue have to split between the threads');
  }
}

/** Fill in the defaults and check the limits, in the order the errors are reported. */
export function resolveOooSizes(s: OooSettings): OooSizes {
  const width = s.width ?? 2;
  const sizes: OooSizes = {
    width,
    robSize: s.robSize ?? 8,
    schedSize: s.schedSize ?? 6,
    fetchQueueSize: s.fetchQueue ?? 4,
    commitWidth: s.commitWidth ?? width,
    threads: s.threads ?? 1,
  };
  checkSizes(sizes);
  return sizes;
}
