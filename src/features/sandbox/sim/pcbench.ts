// "Build my PC" benchmark: the almanac's jobs, run on a copy of the machine and scored against a reference machine. Pure TS, no DOM.
//
// Tasks (`benchtasks.ts`, which a screen loads alone). Every kind of job in the almanac is a task: the player picks any of them, one or a set. One more is not
// a job, the drive test: no job reads a drive in place, so it drives the OS drive's port directly (64 sequential block reads, then 64 scattered ones, stride 37;
// the port's own clock sets the time: `pcbench.disk.ts`).
//
// A run. A task runs its generator template at `BenchTask.scale` on a fresh copy of the machine (`Game.fromSave`): no keys, no inventory (so the bot installs
// nothing), no arrivals (`setJobClasses` turns them all off), a fixed random state. Same build and same task, same score, whatever else was picked. The copy
// boots (OS up, link up for a network job), the key is added with `spawnKey` and the game's own bot plugs it. The time is the game's execution time,
// `Game.lastCompleted.execTicks`: one base tick is one simulated second at 1x. The work is `Key.work`, the reference step count of the program, the same
// on every machine. So rate = work / seconds (the drive test: bytes / seconds).
//
// Score. score = 1000 x rate / REFERENCE_RATE[task] (`pcbench.rates.ts`), rounded. The reference is a machine built for the task (`referenceRig`,
// `pcbench.rig.ts`): a mid machine (Mainstream board, 250 W PSU, cpu2, ram2, NVMe with the OS, GbE card, router and a Cable plan, a GPU and an NPU) that has
// what the job needs too (a fibre plan, a TPM with ECC memory, a multicore CPU under OS 4). It scores about 1000 on its task, by construction
// (`pcbench.test.ts`). Higher is better. overall = the geometric mean of the scores that are not null (0 when none is).
//
// What cannot run says why (`benchIssue`, `pcbench.issues.ts`, from the needs the almanac lists, and a card for the jobs a card does: without one they run on
// the CPU for minutes). A machine that crashes during a run (a thermal error, a VRM droop) says so: the time includes the restarts, and after `CRASH_LIMIT` it
// stops. A machine that does not start or stops says the cause (`pcbench.cause.ts`: the power button does nothing, the power-on check fails, the supply trips, a
// part burns out), and one that runs slower than its parts allow says why (`TaskResult.slowed`: a supply too small, a part that ran hot): no silent low score.
//
// Cost. Every task boots its own copy (8 to 13 base ticks with an OS) and runs 20 to 1900 base ticks, about 0.3 ms each (a threaded job 0.5 ms): all 51 tasks
// take about 6 s on the reference machine, a weaker machine up to 4 times longer. The run is sliced: it gives the event loop a turn every `SLICE_MS`, so the
// 3D stage keeps drawing, and it stops at once on `Stop.aborted`. A job that has run 8 times the reference time is given up (`LIMIT_FACTOR`).

import { Game } from '@/worker/game/game';
import { Prng } from '@/core/sim/prng';
import { PchPhase } from '@/core/sim/memmap';
import { Operator } from '../../economy/sim/operator';
import * as levelSim from '../../economy/sim/levels';
import * as benchTasks from './benchtasks';
import { bootFailure, burntPart, faultOf, Slow, stoppedBy } from './pcbench.cause';
import { storageRate } from './pcbench.disk';
import { benchIssue, listOf } from './pcbench.issues';
import { REFERENCE_RATE } from './pcbench.rates';

export {
  BENCH_GROUPS,
  BENCH_TASKS,
  benchTask,
  overallOf,
  QUICK_TASKS,
  type BenchGroup,
  type BenchTask,
  type RigId,
  type TaskResult,
} from './benchtasks';
export { benchable, benchIssue, benchIssues } from './pcbench.issues';
export { REFERENCE_RATE } from './pcbench.rates';
export { referenceBuild, referenceRig } from './pcbench.rig';

/** Where a run is stopped from: set `aborted` and it ends at the next tick. */
export interface Stop {
  aborted: boolean;
}

/**
 * A job is given up when it has run `LIMIT_FACTOR` times the reference time (a machine that slow has no useful score), but not before `MIN_JOB_TICKS` and not
 * after `MAX_JOB_TICKS` base ticks. A boot is given up after `MAX_BOOT_TICKS`, and a machine that crashes `CRASH_LIMIT` times.
 */
const LIMIT_FACTOR = 8,
  MIN_JOB_TICKS = 600,
  MAX_JOB_TICKS = 16_000,
  MAX_BOOT_TICKS = 3000,
  CRASH_LIMIT = 4;
/** The event loop gets a turn after this many milliseconds of work. */
const SLICE_MS = 8;

const now = (): number => (typeof performance === 'undefined' ? Date.now() : performance.now());

/** A turn of the event loop. A message is a task like a timer, without the timer's 4 ms floor (a run would take half as long again). */
async function yieldTurn(): Promise<void> {
  if (typeof MessageChannel === 'undefined') {
    return new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
  }
  return new Promise((resolve) => {
    const c = new MessageChannel();
    c.port1.addEventListener('message', () => {
      c.port1.close();
      resolve();
    });
    c.port1.start();
    c.port2.postMessage(0);
  });
}

/** Hands the event loop a turn every `SLICE_MS`: a run of seconds does not freeze the page. */
class Pace {
  private since = now();
  due(): boolean {
    return now() - this.since >= SLICE_MS;
  }
  async turn(): Promise<void> {
    await yieldTurn();
    this.since = now();
  }
}

/** What a run shares between its steps: when to give the event loop a turn, and where it is stopped from. */
interface RunControl {
  pace: Pace;
  stop: Stop;
}

/** Run `ids` (the tasks, in the almanac's order; all when omitted) one after the other, each on its own copy. Does not change `game`. Stops after `stop.aborted`. */
export async function runBenchTasks(
  game: Game,
  ids?: readonly string[],
  opts: {
    stop?: Stop;
    onStart?: (task: benchTasks.BenchTask, index: number, total: number) => void;
    onResult?: (result: benchTasks.TaskResult, task: benchTasks.BenchTask) => void;
  } = {},
): Promise<benchTasks.TaskResult[]> {
  const list = benchTasks.BENCH_TASKS.filter((t) => !ids || ids.includes(t.id));
  const stop = opts.stop ?? { aborted: false },
    pace = new Pace(),
    out: benchTasks.TaskResult[] = [];
  for (const [i, task] of list.entries()) {
    if (stop.aborted) {
      break;
    }
    opts.onStart?.(task, i, list.length);
    // oxlint-disable-next-line no-await-in-loop -- the tasks run one after the other, in the order the player sees
    const result = await runTask(game, task, { scale: task.scale, pace, stop });
    if (stop.aborted) {
      break;
    } // (a run that was stopped has no result)
    out.push(result);
    opts.onResult?.(result, task);
    // oxlint-disable-next-line no-await-in-loop -- gives the event loop a turn between two tasks
    await pace.turn();
  }
  return out;
}

/** One task, run now at `scale` (the reference rates are measured at the task's own). Not sliced: for the tests and for re-measuring. */
export async function measureTask(
  game: Game,
  task: benchTasks.BenchTask,
  scale = task.scale,
): Promise<benchTasks.TaskResult> {
  return runTask(game, task, { scale, pace: new Pace(), stop: { aborted: false } });
}

async function runTask(
  game: Game,
  task: benchTasks.BenchTask,
  run: RunControl & { scale: number },
): Promise<benchTasks.TaskResult> {
  const none = (note: string): benchTasks.TaskResult => ({ id: task.id, score: null, seconds: null, note });
  const issue = benchIssue(game, task);
  if (issue !== null) {
    return none(issue);
  }
  const ref = REFERENCE_RATE[task.id] ?? 0; // 0: no reference rate
  const g = await bootedCopy(game, task, run);
  if (!(g instanceof Game)) {
    return none(g.note);
  }
  const done = task.template === null ? storageRate(g) : await jobRate(g, task.template, { ...run, ref });
  if ('note' in done) {
    return none(done.note);
  }
  const crashed = g.errors > 0 ? (faultOf(g) ?? 'the machine crashed') : undefined;
  return {
    id: task.id,
    score: ref > 0 ? Math.round((1000 * done.rate) / ref) : null,
    seconds: done.seconds,
    rate: done.rate,
    ...(ref > 0 ? {} : { note: 'No reference rate for this task yet' }),
    ...(crashed === undefined ? {} : { crashed }),
    ...(done.slowed === undefined ? {} : { slowed: done.slowed }),
  };
}

/** A copy of the build, powered and booted (OS up, and the link up for a network job). Never the live game. A copy that cannot come up says why. */
async function bootedCopy(
  game: Game,
  task: benchTasks.BenchTask,
  { pace, stop }: RunControl,
): Promise<Game | { note: string }> {
  // (fromSave resets the power, the tray and the drives' in-flight commands; the copy starts cold, as a saved game does.)
  const s = game.toSave();
  const g = Game.fromSave({ ...s, tray: [], plugged: null, inventory: [], prngState: new Prng(s.seed).getState() });
  g.setJobClasses(levelSim.JOB_CLASSES.map((c) => c.id)); // no arrivals: the job is the only key
  g.errors = 0; // (the save keeps the player's count and log: only what this copy does counts)
  g.log = [];
  if (!g.powered) {
    const pressed = g.powerButton();
    if (!pressed.ok) {
      return { note: `The machine does not switch on: ${pressed.reason.replace(/^no power: /u, '')}` };
    }
  }
  const op = new Operator(g);
  const link = task.needs.some((n) => n.kind === 'net');
  // (the OS is up as the kernel loads, but the boot phase runs every clock at `osBootBoost`: the copy is ready once the kernel reaches its idle loop, so the drive test reads the drive at the normal boost)
  const ready = (): boolean =>
    (!g.hasOs() || (Boolean(g.snapshot().os?.up) && g.pch.phase !== PchPhase.OsBoot)) && (!link || g.linkUsable);
  for (let t = 0; t < MAX_BOOT_TICKS && !ready() && g.errors < CRASH_LIMIT && stoppedBy(g) === null; t++) {
    if (stop.aborted) {
      return { note: 'stopped' };
    }
    g.advanceBaseTick();
    op.step();
    if (pace.due()) {
      // oxlint-disable-next-line no-await-in-loop -- the slice gives the event loop a turn
      await pace.turn();
    }
  }
  if (!ready()) {
    return { note: stoppedBy(g) ?? burntPart(g) ?? bootFailure(g, link) };
  }
  return g;
}

/** Work per second of the task's job on the booted copy, or a note when it could not run or finish. `ref` is the reference rate (0 when there is none). */
async function jobRate(
  g: Game,
  template: string,
  { scale, ref, pace, stop }: RunControl & { scale: number; ref: number },
): Promise<{ rate: number; seconds: number; slowed?: string | undefined } | { note: string }> {
  const r = g.spawnKey(template, scale);
  if (!r.ok) {
    return { note: r.reason };
  }
  const queued = g.snapshot().tray.find((k) => k.id === r.keyId);
  if (queued && !queued.runnable) {
    return { note: `Needs ${listOf(queued.missing)}` };
  }
  const work = g.tray.waiting().find((k) => k.id === r.keyId)?.work ?? 0;
  const limit =
    ref > 0 ? Math.min(MAX_JOB_TICKS, Math.max(MIN_JOB_TICKS, Math.ceil((LIMIT_FACTOR * work) / ref))) : MAX_JOB_TICKS;
  const op = new Operator(g),
    slow = new Slow();
  for (
    let t = 0;
    t < limit && g.lastCompleted?.id !== r.keyId && g.errors < CRASH_LIMIT && stoppedBy(g) === null;
    t++
  ) {
    if (stop.aborted) {
      return { note: 'stopped' };
    }
    g.advanceBaseTick();
    op.step();
    slow.look(g);
    if (pace.due()) {
      // oxlint-disable-next-line no-await-in-loop -- the slice gives the event loop a turn
      await pace.turn();
    }
  }
  const done = g.lastCompleted;
  if (!done || done.id !== r.keyId) {
    return {
      note:
        stoppedBy(g) ??
        burntPart(g) ??
        (g.errors >= CRASH_LIMIT
          ? `The machine kept crashing: ${faultOf(g) ?? 'it would not stay up'}`
          : `The job did not finish in ${limit} s`),
    };
  }
  const seconds = Math.max(1, done.execTicks);
  return { rate: work / seconds, seconds, slowed: slow.text };
}
