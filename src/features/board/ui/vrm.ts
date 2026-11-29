// Motherboard, VRM and heatsink readouts for the UI (docs/VRM.md, docs/UI.md). Pure: numbers come from the snapshot and
// the spec data, no DOM, no signals. All sim numbers are placeholders, so these readouts are placeholders too.

import { BOARD_TIERS, getSpec } from '../sim/specs';
import type * as specs from '../sim/specs';
import { currentDemand, loadRatio, ramDemand, VRM_OVERLOAD } from '../sim/vrm';
import type { Snapshot } from '@/worker/game/game';
import type * as logic from '@/core/ui/logic';

/** Above this share of the phases' rating the VRM is "working hard" (the efficiency curve starts to fall here). */
export const VRM_BUSY_RATIO = 0.6;

export type VrmZone = 'safe' | 'busy' | 'overload';
export const VRM_ZONE_WORD: Record<VrmZone, string> = { safe: 'Safe', busy: 'Working hard', overload: 'Overload' };
export const VRM_ZONE_HELP: Record<VrmZone, string> = {
  safe: "Well under the phases' rating: cool and steady.",
  busy: 'Past 60% of the rating: the switching parts waste more power and run hotter.',
  overload: 'Past the rating: the voltage sags and wobbles, errors start, and the board heats fast.',
};

/** Zone of a load ratio (demand over the phases' rating; 1 = every phase at its rated current). */
export function vrmZone(ratio: number): VrmZone {
  if (ratio > VRM_OVERLOAD) {
    return 'overload';
  }
  if (ratio >= VRM_BUSY_RATIO) {
    return 'busy';
  }
  return 'safe';
}

/** Which regulator a readout is about: the processor's or the memory's. */
export type VrmRail = 'cpu' | 'ram';

/** Everything the VRM readout shows, from `snapshot.board`. */
export interface VrmReadout {
  rail: VrmRail;
  burnt: boolean;
  tempC: number;
  throttleC: number;
  unstableC: number;
  damageC: number;
  phases: number;
  ampsPerPhase: number;
  capacityA: number;
  demandA: number;
  loadRatio: number;
  /** The load bar runs to at least 1.5 of rating, so the overload zone is visible. */
  barMax: number;
  zone: VrmZone;
  efficiency: number;
  /** Factor on the CPU clock from the VRM's own heat, [0.8, 1]. */
  throttle: number;
  unstable: boolean;
  /** Chance per busy tick of a voltage-droop crash. */
  errProb: number;
  /** Heat the regulator makes right now, W. */
  lossW: number;
  ripple: number;
  tempLevel: logic.Level;
  sink: { name: string; coolingPerC: number } | null;
}

type BoardSnap = NonNullable<Snapshot['board']>;

function tempLevelOf(v: BoardSnap['vrm']): logic.Level {
  if (v.burnt || v.tempC >= v.unstableC) {
    return 'bad';
  }
  return v.tempC >= v.throttleC - 5 ? 'warn' : 'ok';
}

/** The heat the asked regulator makes now, W (the snapshot's total covers both). */
function lossOf(power: Snapshot['power'], b: BoardSnap, rail: VrmRail): number {
  if (rail === 'ram') {
    return b.ramVrm.heatW;
  }
  return power.vrmLossW === undefined ? b.vrm.heatW : power.vrmLossW - b.ramVrm.heatW;
}

/** A part's name without the note in brackets after it. */
const beforeBracket = (name: string): string => {
  const at = name.indexOf(' (');
  return at === -1 ? name : name.slice(0, at);
};

/** `snapshot.board`, which a hand-made fixture may leave out. */
const boardOf = (s: { board?: BoardSnap }): BoardSnap | undefined => s.board;

/** The VRM readout, or null for a snapshot without a board (never produced by the sim; kept for old fixtures). */
export function vrmReadout(s: Snapshot, rail: VrmRail = 'cpu'): VrmReadout | null {
  const b = boardOf(s);
  if (!b) {
    return null;
  }
  const v = rail === 'ram' ? b.ramVrm : b.vrm;
  const sinkDev = rail === 'ram' ? b.ramSink : b.vrmSink;
  const capacityA = v.phases * v.ampsPerPhase;
  const sinkSpec = sinkDev ? getSpec(sinkDev.spec) : undefined;
  return {
    rail,
    burnt: v.burnt,
    tempC: v.tempC,
    throttleC: v.throttleC,
    unstableC: v.unstableC,
    damageC: v.damageC,
    phases: v.phases,
    ampsPerPhase: v.ampsPerPhase,
    capacityA,
    demandA: v.loadRatio * capacityA,
    loadRatio: v.loadRatio,
    barMax: Math.max(1.5, v.loadRatio),
    zone: vrmZone(v.loadRatio),
    efficiency: v.efficiency,
    throttle: v.throttle,
    unstable: v.unstable,
    errProb: v.errProb,
    lossW: lossOf(s.power, b, rail),
    ripple: v.ripple,
    tempLevel: tempLevelOf(v),
    sink:
      sinkDev && sinkSpec && (sinkSpec.kind === 'vrm-sink' || sinkSpec.kind === 'ram-sink')
        ? { name: beforeBracket(sinkSpec.name), coolingPerC: sinkSpec.coolingPerC }
        : null,
  };
}

/** Plain-words status lines for the VRM card. */
export function vrmLines(v: VrmReadout): { level: logic.Level | 'info'; text: string }[] {
  const out: { level: logic.Level | 'info'; text: string }[] = [];
  if (v.burnt) {
    out.push({
      level: 'bad',
      text: 'The VRM burnt out, so the board is dead. Power off and buy a board of the same tier to replace it.',
    });
    return out;
  }
  const mem = v.rail === 'ram';
  if (v.unstable) {
    out.push({
      level: 'bad',
      text: `Unstable: the ${mem ? 'memory ' : ''}regulator is overloaded or too hot, so the machine can crash. Slow the ${mem ? 'memory ' : ''}clock or add a ${mem ? 'RAM ' : ''}VRM heatsink.`,
    });
  } else if (v.zone === 'busy') {
    out.push({ level: 'warn', text: 'Working hard: most of its rating is in use. Keep the clock near stock.' });
  }
  if (v.throttle < 1) {
    out.push({
      level: 'warn',
      text: `Throttling: the regulator is too hot, so the ${mem ? 'memory' : 'processor'} is held back.`,
    });
  }
  if (!v.sink) {
    out.push({
      level: 'info',
      text: mem
        ? 'No RAM VRM heatsink. A small one on the board cools the memory regulator.'
        : 'No VRM heatsink. A small one on the board cools the regulator.',
    });
  }
  return out;
}

export { boardCards } from './vrmcards';
export type { BoardCard } from './vrmcards';

/** The motherboard tier the sim would plan: the installed one, or a bigger board in the inventory. */
export function plannedBoardTier(s: Snapshot): number {
  let tier = s.boardTier;
  for (const i of s.inventory) {
    if (i.kind !== 'board') {
      continue;
    }
    const n = Number(i.spec.slice(5));
    if (n > tier) {
      tier = n;
    }
  }
  return tier;
}

/**
 * The warning on a CPU upgrade row: the stock clock's current demand over the planned board's VRM rating. Null when the
 * board can feed it (demand at or under the phases' rating).
 */
export function cpuVrmWarning(s: Snapshot, cpuId: string): string | null {
  const spec = getSpec(cpuId);
  const tier = BOARD_TIERS[plannedBoardTier(s)];
  if (!spec || spec.kind !== 'cpu' || !tier) {
    return null;
  }
  const demand = currentDemand(spec.loadW, 1);
  if (loadRatio(tier.vrm, demand) <= VRM_OVERLOAD) {
    return null;
  }
  return "this board's VRM can't feed it: expect throttling or crashes";
}

export const LIQUID_VRM_NOTE = "liquid coolers don't cool the VRM: add a VRM heatsink";

/** Liquid coolers give the VRM no airflow: without a VRM heatsink the regulator has nothing to cool it. Null otherwise. */
export function liquidVrmNote(s: Snapshot, coolerId: string): string | null {
  const spec = getSpec(coolerId);
  if (!spec || spec.kind !== 'cooler' || spec.vrmAirPerC > 0) {
    return null;
  }
  return s.board?.vrmSink ? null : LIQUID_VRM_NOTE;
}

/** The clock axis of one memory stick: its range and where heat or its regulator's rating make it throttle or crash (raw, may lie outside the range). */
export interface RamZones {
  min: number;
  max: number;
  base: number;
  throttleAt: number;
  unstableAt: number;
  overloadAt: number;
}

/** The spec of a memory stick on the board. */
function ramSpecOf(id: string): specs.RamSpec {
  const spec = getSpec(id);
  if (spec?.kind !== 'ram') {
    throw new Error(`no memory spec '${id}'`);
  }
  return spec;
}

/**
 * Where on the clock axis a stick throttles (steady heat reaches its throttle temperature), goes unstable (heat) and overloads
 * the board's memory regulator (every other stick held at its current clock), from the sim's own steady-state model.
 */
export function ramZones(s: Snapshot, devId: string): RamZones | null {
  const dev = s.devices.find((d) => d.id === devId);
  const spec = dev ? getSpec(dev.spec) : undefined;
  const tier = BOARD_TIERS[s.boardTier];
  if (!dev || !spec || spec.kind !== 'ram' || !tier) {
    return null;
  }
  const heat = spec.loadW * spec.heatFactor;
  const at = (t: number) =>
    heat > 0 ? spec.clock.base * Math.cbrt(((t - 25) * spec.thermal.passive) / heat) : spec.clock.max;
  const others = s.devices
    .filter((d) => d.kind === 'ram' && d.id !== devId && !d.burnt)
    .map((d) => {
      const sp = ramSpecOf(d.spec);
      const r = (d.requestedClock ?? sp.clock.base) / sp.clock.base;
      return { w: sp.loadW * r ** 3, r };
    });
  const cap = tier.ramVrm.phases * tier.ramVrm.ampsPerPhase * VRM_OVERLOAD;
  const demandAt = (clock: number) => {
    const r = clock / spec.clock.base;
    const all = [...others, { w: spec.loadW * r ** 3, r }];
    return ramDemand(
      all.reduce((a, x) => a + x.w, 0),
      all.reduce((a, x) => a + x.r, 0) / all.length,
    );
  };
  let lo = spec.clock.min,
    hi = spec.clock.max * 2;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (demandAt(mid) > cap) {
      hi = mid;
    } else {
      lo = mid;
    }
  }
  const overloadAt = demandAt(spec.clock.max * 2) > cap ? hi : Infinity;
  return {
    min: spec.clock.min,
    max: spec.clock.max,
    base: spec.clock.base,
    throttleAt: at(spec.thermal.throttleC),
    unstableAt: at(spec.thermal.unstableC),
    overloadAt,
  };
}

/** Warning on a memory upgrade row: the stock load of every stick over the planned board's memory regulator. Null when it can feed them. */
export function ramVrmWarning(s: Snapshot, ramId: string): string | null {
  const spec = getSpec(ramId);
  const tier = BOARD_TIERS[plannedBoardTier(s)];
  if (!spec || spec.kind !== 'ram' || !tier) {
    return null;
  }
  const sticks = s.devices.filter((d) => d.kind === 'ram' && !d.burnt).length;
  const demand = ramDemand(spec.loadW * Math.max(1, sticks), 1);
  if (loadRatio(tier.ramVrm, demand) <= VRM_OVERLOAD) {
    return null;
  }
  return "this board's memory VRM can't feed it: expect crashes";
}
