// The job log's tables and the pure helpers that read the snapshot for it. It is also the log's one door to the jobs feature: the other log
// files take `joblog` and `openAlmanacFor` from here, so the core's imports of feature code do not grow.
import { dexEntry } from '@/features/jobs/sim/jobdex';
import type { KeySnap, KeyStage, Snapshot } from '@/worker/game/game';
// oxlint-disable-next-line unicorn/prefer-export-from -- this file uses the namespace too: a second statement would add a core import of feature code
import * as joblog from '@/features/jobs/sim/joblog';
import type { IconName } from '@/features/economy/ui/shop/picker';

export { joblog };
export { openAlmanacFor } from '@/features/jobs/ui/almanacState';

export const nameOf = (type: string): string => dexEntry(type)?.name ?? type;
/** True when the almanac has a page for this kind of job. */
export const hasPage = (type: string): boolean => dexEntry(type) !== undefined;
export const pct = (x: number): string => `${Math.round(x * 100)}%`;

export const PHASES = [
  [
    'wait',
    'Waiting',
    'clock',
    'The time from the job arriving until the machine took it: a power-off, a busy port, a waiting offer',
  ],
  [
    'queue',
    'Queued',
    'disk',
    'The time from the machine taking the job (USB or download, the spool, the OS queue) until it first ran; absent without an OS',
  ],
  ['run', 'Running', 'bolt', 'The time from the job first running until its result was written'],
  ['collect', 'Collecting', 'box', 'The time from the result being written until the client had it'],
] as const satisfies readonly (readonly [keyof joblog.Phases, string, IconName, string])[];

/** The four parts of a time bar, in words. */
export const phaseText = (p: joblog.Phases): string =>
  `waiting ${Math.round(p.wait)}s, queued ${Math.round(p.queue)}s, running ${Math.round(p.run)}s, collecting ${Math.round(p.collect)}s`;

/** The four parts and their sum. */
export function phasesFrom({ wait, queue, run, collect }: Omit<joblog.Phases, 'total'>): joblog.Phases {
  return { wait, queue, run, collect, total: wait + queue + run + collect };
}

/** The icon of each thing that can hold a job up. */
export const KIND_ICON: Record<joblog.VerdictKind, IconName> = {
  queue: 'clock',
  collect: 'box',
  memory: 'memory',
  branch: 'gauge',
  deps: 'wave',
  port: 'slot',
  paging: 'warn',
  compute: 'cpu',
  card: 'card',
  lost: 'lock',
  none: 'check',
};
const STALL_KIND: Record<string, joblog.VerdictKind> = {
  cache: 'memory',
  flush: 'branch',
  data: 'deps',
  struct: 'port',
};
/** What a stall of the run's cycles counts as. */
export const stallKind = (key: string): joblog.VerdictKind => STALL_KIND[key] ?? 'none';

/** How each stage of a job still on the machine reads: an icon, a word, and the colour family it shares with the log's phases (amber waiting, green running, violet collecting). */
export const STAGE: Record<KeyStage, readonly [IconName, string, joblog.VerdictKind]> = {
  tray: ['box', 'In the tray', 'queue'],
  offer: ['net', 'On offer', 'queue'],
  downloading: ['down', 'Downloading', 'queue'],
  ingesting: ['disk', 'Loading', 'queue'],
  spooled: ['disk', 'On the drive', 'queue'],
  queued: ['clock', 'Queued', 'queue'],
  running: ['bolt', 'Running', 'compute'],
  result: ['box', 'Result ready', 'collect'],
  flashing: ['up', 'Writing result', 'collect'],
  uploading: ['up', 'Uploading', 'collect'],
  done: ['check', 'Collect it', 'collect'],
};
/** Running first, then the ones with a result, then the ones queued on the machine, then the ones not taken yet; the oldest first inside each. */
const STAGE_RANK: Record<KeyStage, number> = {
  running: 0,
  flashing: 1,
  result: 1,
  done: 1,
  uploading: 2,
  queued: 2,
  ingesting: 2,
  downloading: 2,
  spooled: 3,
  offer: 4,
  tray: 5,
};

/** Every job the machine has been given and has not finished with: the plugged key, the spool, the offers at the ISP and the tray. */
export function inFlight(s: Snapshot): KeySnap[] {
  const seen = new Set<number>(),
    out: KeySnap[] = [];
  for (const k of [s.plugged, ...(s.net?.spooled ?? []), ...(s.net?.offers ?? []), ...s.tray]) {
    if (k && !seen.has(k.id)) {
      seen.add(k.id);
      out.push(k);
    }
  }
  return out.toSorted((a, b) => STAGE_RANK[a.stage] - STAGE_RANK[b.stage] || a.arrivalTick - b.arrivalTick);
}
