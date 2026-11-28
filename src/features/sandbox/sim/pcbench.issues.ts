// What the benchmark (`pcbench.ts`) cannot run on a machine, and why. Pure TS, no DOM.

import type { Game } from '@/worker/game/game';
import * as boardSim from '../../board/sim';
import * as levelSim from '../../economy/sim/levels';
import { getOsSpec } from '../../os/sim';
import * as benchTasks from './benchtasks';

/** A need, as the bench says it (the almanac's phrase for the OS and the cores does not name the tier or the count). */
function say(n: levelSim.Need): string {
  if (n.kind === 'os') {
    return n.min > 1 ? `${getOsSpec(`os${n.min}`)?.name ?? `OS ${n.min}`} or newer` : 'an OS';
  }
  if (n.kind === 'cores') {
    return `a CPU with ${n.min} logical cores`;
  }
  return levelSim.describeNeed(n).long;
}

/** "a", "a and b", "a, b and c". */
export const listOf = (items: readonly string[]): string =>
  items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;

const has = (game: Game, kind: string): boolean =>
  game.board.devices.some((d) => d.burnt !== true && boardSim.deviceSpec(d).kind === kind);

/**
 * Why each of the tasks (all when `ids` is omitted) cannot run on this machine as it stands; null when it can. The machine is not run: this reads the parts
 * and the link's wiring (a plan, a router, the cable, an OS and its memory; whether the link is up needs the machine on). Worked out once for all of them.
 */
export function benchIssues(game: Game, ids?: readonly string[]): Map<string, string | null> {
  const out = new Map<string, string | null>();
  const tasks = benchTasks.BENCH_TASKS.filter((t) => !ids || ids.includes(t.id));
  if (!game.sandbox) {
    return new Map(tasks.map((t) => [t.id, 'The benchmark needs a sandbox game']));
  }
  const link = game.computeLink();
  const wired = link.state !== 'no-device' && link.state !== 'no-cable' && link.state !== 'no-os' && link.port.mbps > 0;
  const caps = game.capsWith(wired),
    gpu = has(game, 'gpu'),
    npu = has(game, 'npu');
  for (const t of tasks) {
    const missing = t.needs.filter((n) => !levelSim.needsMet([n], caps).ok);
    let why: string | null = null;
    if (t.template === null) {
      why = has(game, 'storage') ? null : 'Needs a storage drive';
    } else if (!wired && missing.some((n) => n.kind === 'net')) {
      const { reason } = link;
      why =
        reason !== undefined && reason !== null && reason !== ''
          ? `${reason.charAt(0).toUpperCase()}${reason.slice(1)}`
          : 'Needs a network link';
    } else if (missing.length > 0) {
      why = `Needs ${listOf(missing.map((n) => say(n)))}`;
    } else if (t.accel === 'gpu' && !gpu) {
      why = 'Needs a graphics card: without one it runs on the CPU, many times slower';
    } else if (t.accel === 'npu' && !npu && !gpu) {
      why = 'Needs an AI card or a graphics card: without one it runs on the CPU, many times slower';
    }
    out.set(t.id, why);
  }
  return out;
}

/** Why this task cannot run on this machine as it stands, or null when it can (`benchIssues` for one). */
export const benchIssue = (game: Game, task: benchTasks.BenchTask): string | null =>
  benchIssues(game, [task.id]).get(task.id) ?? null;

/** The tasks of `ids` (all when omitted) this machine can run. */
export function benchable(game: Game, ids?: readonly string[]): benchTasks.BenchTask[] {
  const issues = benchIssues(game, ids);
  return benchTasks.BENCH_TASKS.filter((t) => issues.has(t.id) && issues.get(t.id) === null);
}
