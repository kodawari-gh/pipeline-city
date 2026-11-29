// Guided tutorial, pure logic. The current step is the first step not yet done, judged from the snapshot: the sticky
// `progress` flags where there is one, else live state (an item in the inventory, the phase, a key's stage). Loading a
// save mid-way resumes at the right step, and out-of-order actions are simply skipped past. Only the welcome card
// (Start) and the last card (Got it) have buttons, plus the one-time "Next lesson: the OS" offer. No DOM, no signals.
//
// The tutorial covers the game up to the network: building the machine, the first jobs, storage and the OS. The network
// itself (level 4) is the next goal the last card points at, not a lesson.
//
// Each step is one short instruction (`text`); the explanation is part of the text, in plain words, written for someone who has never opened a computer. A step belongs
// to a chapter (`Build`, `First jobs`, `The OS`), which the card shows instead of "step 17 of 33".
//
// The steps are in `stepsWorkshop.ts` and `stepsOsNet.ts`, the "why not" lines in `stepProblem.ts`.

import type * as types from './tutorialTypes';
import { INITIAL_TUTORIAL } from './tutorialTypes';
import { WORKSHOP_STEPS } from './stepsWorkshop';
import { OS_NET_STEPS } from './stepsOsNet';
import { must } from '../../cpu/sim/must';
import type { Snapshot } from '@/worker/game/game';
import type { Progress } from '@/worker/game/save';

export { INITIAL_TUTORIAL } from './tutorialTypes';
export type { StepDef, StepId, TutorialState } from './tutorialTypes';
export { pendingUpgrade } from './tutorialQueries';
export { INVENTORY_ID } from './tutorialTargets';
export { stepProblem } from './stepProblem';

export const STEPS: types.StepDef[] = [...WORKSHOP_STEPS, ...OS_NET_STEPS];

/** The twelve steps before storage and the OS existed. A player who finished them is not forced through the rest. */
const OLD_FLAGS: (keyof Progress)[] = [
  'cpuInstalled',
  'ramInstalled',
  'psuInstalled',
  'monitorInstalled',
  'atxConnected',
  'cpuPowerConnected',
  'videoConnected',
  'poweredOn',
  'firstKeyPlugged',
  'firstJobDone',
  'firstKeyEjected',
  'firstPurchase',
];

const anyFlag = (p: Progress) => Object.values(p).some(Boolean);

/**
 * Progress as seen by the tutorial. Normally the snapshot's sticky flags. When replaying, the flags are all true
 * already, so judge from live state and from changes against the baseline taken when the replay began.
 */
export function effectiveProgress(s: Snapshot, st: types.TutorialState): Progress {
  if (st.replay === null) {
    return s.progress;
  }
  const b = st.replay;
  const has = (kind: string) => s.devices.some((d) => d.kind === kind && !d.burnt);
  const cable = (id: string) => s.cables.some((c) => c.id === id && c.connected);
  const ejected = s.completed > b.completed;
  const owned = s.devices.length + s.inventory.length;
  const done = ejected || Boolean(s.plugged?.done);
  return {
    cpuInstalled: has('cpu'),
    coolerInstalled: has('cooler'),
    psuInstalled: has('psu'),
    ramInstalled: has('ram'),
    monitorInstalled: has('display'),
    atxConnected: cable('atx'),
    cpuPowerConnected: cable('cpu'),
    videoConnected: cable('video'),
    mainsConnected: cable('pcmains') && cable('monmains'),
    poweredOn: s.powered && s.phase !== 'off',
    storageInstalled: s.storage.length > 0,
    osInstalled: Boolean(s.os),
    firstOsJob: s.progress.firstOsJob,
    firstKeyPlugged: Boolean(s.plugged) || done,
    firstManualCycle:
      s.completed >= b.completed + 2 ||
      (ejected && Boolean(s.plugged) && s.powered && s.phase !== 'halted' && s.phase !== 'off'),
    firstJobDone: done,
    firstKeyEjected: ejected,
    firstPurchase: owned > b.owned,
    ispBought: s.progress.ispBought,
    routerInstalled: s.progress.routerInstalled,
    lanConnected: s.progress.lanConnected,
    linkUp: s.progress.linkUp,
    firstNetJob: s.progress.firstNetJob,
  };
}

/** Whether a step is complete: its flag, else its live test. */
function isDone(step: types.StepDef, s: Snapshot, seen: { p: Progress; acks: string[] }): boolean {
  const { p, acks } = seen;
  if (step.ack === true) {
    return acks.includes(step.id) || p.firstManualCycle || p.firstPurchase;
  }
  if (step.done) {
    return step.done(s, p);
  }
  return step.flag === null ? false : p[step.flag];
}

const tutorialActive = (st: types.TutorialState) => !st.skipped && !st.finished;

/**
 * A player who finished the first tutorial before the OS lesson existed (or a migrated save with all of its flags). They
 * are not forced through the new steps: they get one offer card instead. Never true for a replay or for anyone with the lesson.
 */
export function legacyFinished(s: Snapshot, st: types.TutorialState): boolean {
  if (st.osLesson || st.replay !== null) {
    return false;
  }
  return st.finished || (!st.welcomed && OLD_FLAGS.every((f) => s.progress[f]));
}

/** Show the "Next lesson: the OS" card once: a legacy player who has not answered it and did not skip the tutorial. */
export function offerNextLesson(s: Snapshot, st: types.TutorialState): boolean {
  return !s.sandbox && !st.skipped && !st.offered && legacyFinished(s, st);
}

/** The step to show now, or null when the tutorial is skipped, finished, or a legacy player is not taking the lesson. */
export function currentStep(s: Snapshot, st: types.TutorialState): types.StepDef | null {
  // The sandbox has no tutorial: its progress flags are all set, which would otherwise look like a finished campaign.
  if (s.sandbox || !tutorialActive(st) || legacyFinished(s, st)) {
    return null;
  }
  const p = effectiveProgress(s, st);
  const welcomed = st.welcomed || (st.replay === null && anyFlag(p));
  if (!welcomed) {
    return must(STEPS[0], 'first step');
  }
  const open = STEPS.find(
    (step) => step.id !== 'welcome' && step.id !== 'done' && !isDone(step, s, { p, acks: st.acks }),
  );
  return open ?? must(STEPS.at(-1), 'last step');
}

/** Position of a step inside its chapter ("Build 3 of 7"), skipping the welcome and final cards. */
export function stepCount(step: types.StepDef): { n: number; total: number; chapter: types.Chapter | null } {
  if (step.chapter === null) {
    return { n: 0, total: 0, chapter: null };
  }
  const mine = STEPS.filter((x) => x.chapter === step.chapter);
  return { n: mine.findIndex((x) => x.id === step.id) + 1, total: mine.length, chapter: step.chapter };
}

/** Milestones added with the OS and network lessons: any of them set means the player took those lessons. */
const LESSON_FLAGS: (keyof Progress)[] = [
  'storageInstalled',
  'osInstalled',
  'firstOsJob',
  'ispBought',
  'routerInstalled',
  'lanConnected',
  'linkUp',
  'firstNetJob',
];

/** A stored value that may carry these fields; each one still has to be checked. */
const isStored = <K extends string>(value: unknown): value is Partial<Record<K, unknown>> =>
  typeof value === 'object' && value !== null;

const replayBase = (r: unknown): types.TutorialState['replay'] =>
  isStored<'completed' | 'owned'>(r) && typeof r.completed === 'number' && typeof r.owned === 'number'
    ? { completed: r.completed, owned: r.owned }
    : null;

export function resumeState(raw: unknown): types.TutorialState {
  const o: Partial<Record<keyof types.TutorialState, unknown>> = isStored<keyof types.TutorialState>(raw) ? raw : {};
  return {
    welcomed: o.welcomed === true,
    skipped: o.skipped === true,
    finished: o.finished === true,
    replay: replayBase(o.replay),
    osLesson: o.osLesson === true,
    offered: o.offered === true,
    acks: Array.isArray(o.acks) ? o.acks.filter((x): x is string => typeof x === 'string') : [],
  };
}

/**
 * The tutorial state for a loaded save: the one saved with it, else (an older save) derived from its flags. A save with
 * every first-lesson flag and none of the later ones is a legacy finish: not welcomed, so it gets the OS offer.
 */
export function tutorialForSave(raw: unknown, p: Progress): types.TutorialState {
  if (typeof raw === 'object' && raw !== null) {
    return resumeState(raw);
  }
  const osLesson = LESSON_FLAGS.some((f) => p[f]);
  const legacy = !osLesson && OLD_FLAGS.every((f) => p[f]);
  return { ...INITIAL_TUTORIAL, welcomed: anyFlag(p) && !legacy, osLesson, offered: osLesson };
}
