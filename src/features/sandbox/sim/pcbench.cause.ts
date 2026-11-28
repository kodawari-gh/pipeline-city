// Why a benchmark copy (`pcbench.ts`) stopped, burnt a part or ran slow, in the machine's own terms. Pure TS, no DOM.

import type { Game } from '@/worker/game/game';
import * as boardSim from '../../board/sim';
import { KIND_NAME } from '../../board/sim/buildalerts';

/** The first thing the copy logged as a fault since it was made, as a cause ("VRM voltage droop"). */
export function faultOf(g: Game): string | null {
  const l = g.log.find((x) => x.kind === 'fault');
  return l ? l.text.replace(/: the machine crashed and rebooted$/u, '') : null;
}

/**
 * What has stopped a copy for good, in the machine's own terms (the benchmark says the cause, not "it did not finish"): a supply that tripped, the board's
 * regulators that burnt out, a start-up check that fails. Null while the machine can still run.
 */
export function stoppedBy(g: Game): string | null {
  if (g.thermal.power.tripped) {
    return `The power supply tripped: the parts draw ${Math.round(boardSim.fullDrawW(g.board))} W at full load and it gives ${boardSim.installedPsu(g.board)?.spec.watts ?? 0} W`;
  }
  if (g.board.burnt === true) {
    return "The board's voltage regulators burnt out: they ran too hot or too hard";
  }
  // (a CPU that burnt out in the run fails the power-on check as well, which says only "burnt out": the heat is the cause)
  if (g.postError) {
    return burntPart(g, 'cpu') ?? `The machine does not start: ${g.postError.reason}`;
  }
  return null;
}

/** The first part that burnt out (a burnt card or drive does not stop the others: this is for a job that did not finish), as a cause. `kind`: only a part of that kind. */
export function burntPart(g: Game, kind?: boardSim.DeviceKind): string | null {
  for (const d of g.board.devices) {
    const found = boardSim.deviceSpec(d).kind;
    const name = KIND_NAME[found];
    if (d.burnt === true && name !== undefined && name !== '' && (kind === undefined || found === kind)) {
      return `The ${name} burnt out: it ran too hot`;
    }
  }
  return null;
}

/** Why the booted copy never got ready, when nothing stopped it and no part burnt. `link`: the task needs the network. */
export function bootFailure(g: Game, link: boolean): string {
  if (g.errors > 0) {
    return `The machine crashed: ${faultOf(g) ?? 'it would not stay up'}`;
  }
  return link ? 'No network link (an OS and a linked router are needed)' : 'The OS did not come up';
}

/**
 * What slows the machine right now below what its parts allow, and why: the supply too small for the load (every clock is cut to what it can carry), or the
 * part that throttles from heat (the board's regulators too). Null at full speed. `Slow` keeps the worst of a run.
 */
function slowNow(g: Game): { speed: number; why: string } | null {
  const th = g.thermal;
  if (th.power.off) {
    return null;
  }
  let worst = {
    speed: th.power.psuFactor,
    why: `The power supply is too small (${Math.round(th.power.budgetW)} W for ${Math.round(boardSim.fullDrawW(g.board))} W at full load)`,
  };
  const found: (typeof worst)[] = [];
  for (const d of g.board.devices) {
    const name = KIND_NAME[boardSim.deviceSpec(d).kind],
      st = th.state(d.id);
    if (name !== undefined && name !== '' && st) {
      found.push({ speed: st.throttle, why: `The ${name} ran hot (${Math.round(st.tempC)} C)` });
    }
  }
  found.push(
    { speed: th.vrm.throttle, why: `The board's voltage regulator ran hot (${Math.round(th.vrm.tempC)} C)` },
    { speed: th.ramVrm.throttle, why: `The memory's regulator ran hot (${Math.round(th.ramVrm.tempC)} C)` },
  );
  for (const f of found) {
    if (f.speed < worst.speed) {
      worst = f;
    }
  }
  return worst.speed < 0.995 ? worst : null;
}

/** The slowest the machine ran in a job and the cause, as the result says it ("The CPU ran hot (88 C): it ran at 80% of its speed"). */
export class Slow {
  private worst: { speed: number; why: string } | null = null;
  look(g: Game): void {
    const s = slowNow(g);
    if (s && (!this.worst || s.speed < this.worst.speed)) {
      this.worst = s;
    }
  }
  get text(): string | undefined {
    return this.worst ? `${this.worst.why}: it ran at ${Math.round(this.worst.speed * 100)}% of its speed` : undefined;
  }
}
