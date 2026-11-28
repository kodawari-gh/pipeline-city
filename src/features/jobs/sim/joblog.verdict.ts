// A plain reading of a job log entry: what held the job up, and what to try.

import { livePhases, phasesOf } from './joblog.core';
import type * as joblogTypes from './joblog.core';

type JobLogEntry = joblogTypes.JobLogEntry;
type JobWindow = joblogTypes.JobWindow;
type LiveShape = joblogTypes.LiveShape;
type Phases = joblogTypes.Phases;

/** What held a job up, in one word the UI can colour and draw an icon for. */
export type VerdictKind =
  'queue' | 'collect' | 'memory' | 'branch' | 'deps' | 'port' | 'paging' | 'compute' | 'card' | 'lost' | 'none';

export interface Verdict {
  /** What dominated: the machine was busy, the job was slow to run, or the result sat. */
  where: 'wait' | 'run' | 'collect' | 'none';
  /** The cause as a kind and a one or two word label (the sentence and the hint are for a tooltip). */
  kind: VerdictKind;
  tag: string;
  /** One line: what happened. */
  text: string;
  /** What to try. */
  hint: string;
}

const roundPhases = (p: Phases): Phases => ({
  wait: Math.round(p.wait),
  queue: Math.round(p.queue),
  run: Math.round(p.run),
  collect: Math.round(p.collect),
  total: Math.round(p.total),
});
const pc = (x: number) => `${Math.round(x * 100)}%`;

/** A plain reading of a log entry: the largest phase, and for a run, what the machine spent its cycles on. A reloaded job says its counters are since the reload. */
export function verdictOf(e: JobLogEntry): Verdict {
  const v = readingOf(e);
  return e.reloaded && v.where === 'run' && v.kind !== 'card' && e.win
    ? { ...v, text: `${v.text} (counters since the reload)` }
    : v;
}

/** The readings of the entries that did not end as a finished job. */
const ENDED: Record<Exclude<joblogTypes.JobOutcome, 'done'>, Verdict> = {
  completed: {
    where: 'none',
    kind: 'none',
    tag: 'Held',
    text: 'The contract ran to its end with the data intact.',
    hint: 'Mirrored storage pays a bonus.',
  },
  lost: {
    where: 'none',
    kind: 'lost',
    tag: 'Data lost',
    text: 'The data was lost: a drive burnt or its blocks went bad.',
    hint: 'A RAID mirror survives the loss of one member; watch the wear of the drive.',
  },
  breached: {
    where: 'none',
    kind: 'lost',
    tag: 'Breached',
    text: 'Too many reads were missed: the OS was down, the drive was not mounted or the queue was full.',
    hint: 'Keep the OS up with the drive mounted, and a deeper queue (NVMe) for busy contracts.',
  },
  expired: {
    where: 'wait',
    kind: 'lost',
    tag: 'Taken back',
    text: 'A client took it back at its deadline: the machine could not run it.',
    hint: 'Look at what it needs in the almanac (OS, drive, RAM, network) and add that.',
  },
  declined: {
    where: 'none',
    kind: 'lost',
    tag: 'Declined',
    text: 'You declined it.',
    hint: 'Declining costs a little reputation outside the sandbox.',
  },
};

function readingOf(e: JobLogEntry): Verdict {
  if (e.outcome !== 'done') {
    return { ...ENDED[e.outcome] };
  }
  const p = roundPhases(phasesOf(e));
  if (p.total <= 0) {
    return { where: 'none', kind: 'none', tag: 'Quick', text: 'Too quick to tell.', hint: '' };
  }
  return heldUpReading(p) ?? runReading(e, p);
}

/** The reading of a job whose time went mostly outside its run (held up, or its result sat), or undefined. */
function heldUpReading(p: Phases): Verdict | undefined {
  // Not yet running, before the machine took it or inside it, is one thing to the player: the job was held up.
  const held = p.wait + p.queue;
  const v = { held, run: p.run, collect: p.collect };
  let top: keyof typeof v = 'held';
  for (const k of ['run', 'collect'] as const) {
    if (v[k] > v[top]) {
      top = k;
    }
  }
  const share = v[top] / p.total;
  if (top === 'run' || share <= 0.4) {
    return undefined;
  }
  if (top === 'collect') {
    return {
      where: 'collect',
      kind: 'collect',
      tag: 'Result sat',
      text: `The result sat ${p.collect}s waiting to be collected (${pc(share)} of the time).`,
      hint: "Take the key out as soon as the machine shows the result; the key's auto-eject does it for you.",
    };
  }
  return {
    where: 'wait',
    kind: 'queue',
    tag: 'Queue',
    text: `It waited ${held}s for the machine${p.queue > 0 ? ` (${p.queue}s of it in the machine's queue)` : ''} (${pc(share)} of the time).`,
    hint: 'The machine was busy or off: a faster CPU shortens each job, an OS runs several at once, and a network plan feeds it without keys.',
  };
}

/** The reading of a job's run: on the card, without counters, or from what the counters say. */
function runReading(e: JobLogEntry, p: Phases): Verdict {
  if (e.gpu) {
    return {
      where: 'run',
      kind: 'card',
      tag: 'On the card',
      text: `It ran ${p.run}s on the graphics card while the CPU waited on its status.`,
      hint: "More lanes, a faster card clock or more card memory shorten the run; the CPU's stalls do not apply here.",
    };
  }
  const w = e.win;
  if (!w || w.cycles <= 0) {
    return {
      where: 'run',
      kind: 'none',
      tag: 'Ran',
      text: `It ran ${p.run}s.`,
      hint: e.reloaded
        ? 'No counters for this run: the game was reloaded during it.'
        : 'No counters for this run (the machine restarted during it).',
    };
  }
  return counterReading(w, p);
}

/** A stall cause: its cycles, what the machine was doing, what to try, and the verdict's kind and tag. */
type Stall = [number, string, string, VerdictKind, string];

/** The stall cause with the most cycles. */
function worstStall(w: JobWindow): Stall {
  let worst: Stall = [
    w.stallCache,
    'waiting on memory (cache misses)',
    'More cache, faster RAM, or a CPU with a better cache; the almanac shows how much the job leans on memory.',
    'memory',
    'Memory-bound',
  ];
  const others: Stall[] = [
    [
      w.stallFlush,
      'throwing away mispredicted work',
      'A CPU with a better branch predictor; the almanac shows how many branches the job has.',
      'branch',
      'Branchy',
    ],
    [
      w.stallLoad + w.stallData,
      'waiting on earlier results',
      'A CPU that forwards results or issues out of order.',
      'deps',
      'Dependencies',
    ],
    [w.stallStruct, 'queuing for the memory port', 'A CPU with a wider memory path.', 'port', 'Port-bound'],
  ];
  for (const s of others) {
    if (s[0] > worst[0]) {
      worst = s;
    }
  }
  return worst;
}

function counterReading(w: JobWindow, p: Phases): Verdict {
  const [sv, sn, sh, sk, st] = worstStall(w);
  const sShare = sv / w.cycles,
    cpi = w.retired > 0 ? w.cycles / w.retired : 0;
  const tlbBad = w.tlbMisses + w.pageFaults > w.retired * 0.02;
  if (w.pageFaults > 50 || (tlbBad && w.pageFaults > 0 && w.pageFaults > w.tlbMisses * 0.05)) {
    return {
      where: 'run',
      kind: 'paging',
      tag: 'Paging',
      text: `It ran ${p.run}s with ${w.pageFaults} page faults and ${w.tlbMisses} TLB misses: the paged OS spent its time mapping memory.`,
      hint: "Fewer pages touched helps: more RAM does not, the faults come from first touches. A smaller working set or a later OS tier's lazy mapping.",
    };
  }
  if (sShare >= 0.2) {
    return {
      where: 'run',
      kind: sk,
      tag: st,
      text: `It ran ${p.run}s, ${pc(sShare)} of the cycles ${sn} (CPI ${cpi.toFixed(2)}).`,
      hint: sh,
    };
  }
  return {
    where: 'run',
    kind: 'compute',
    tag: 'Compute-bound',
    text: `It ran ${p.run}s and kept the CPU busy (CPI ${cpi.toFixed(2)}, ${pc(sShare)} stalls).`,
    hint: 'Compute bound: a higher clock, a wider or out-of-order CPU, or a multiplier if the job multiplies.',
  };
}

/** A reading of a job that is running now, from the cycles counted so far: what is holding it up, or null while there is nothing to read yet. */
export function liveVerdict(k: LiveShape, now: number): Verdict | null {
  const w = k.live;
  if (!w || w.cycles < 200) {
    return null;
  }
  const run = Math.max(1, livePhases(k, now).run);
  const v = verdictOf({
    id: 0,
    type: '',
    scale: 1,
    outcome: 'done',
    arrival: 0,
    start: 0,
    finish: run,
    end: run,
    deadline: 0,
    payout: 0,
    late: false,
    attempts: 1,
    os: 0,
    ...(k.gpu ? { gpu: true as const } : {}),
    ...(k.reloaded ? { reloaded: true as const } : {}),
    win: w,
  });
  return v.kind === 'none' || v.kind === 'queue' || v.kind === 'collect' || v.kind === 'lost' ? null : v;
}
