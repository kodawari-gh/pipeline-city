// Game feature: the snapshot's board block, its devices, slots and rails. snapshot.ts re-exports it, so every export is a `Game` method.

import * as boardSim from '../../features/board/sim';
import { AIR_ZONES } from '../../features/board/sim/airflow';
import { must } from '../../features/cpu/sim/must';
import type { Game } from './game';
import type { BoardSnap, DeviceSnap, SlotSnap, Snapshot, VrmSnap } from './types';

export function deviceSnap(this: Game, d: boardSim.InstalledDevice): DeviceSnap {
  const s = boardSim.deviceSpec(d);
  const t = this.thermal.state(d.id);
  return {
    id: d.id,
    spec: d.spec,
    kind: s.kind,
    name: s.name,
    slot: d.slot,
    burnt: Boolean(d.burnt),
    requestedClock: d.clock ?? null,
    effectiveClock: t?.effClock ?? 0,
    tempC: t?.tempC ?? 25,
    powerW: t?.powerW ?? 0,
    throttle: t?.throttle ?? 1,
    unstable: t?.unstable ?? false,
    fan: t?.fan ?? 0,
  };
}

/** The queued install, with the slot it will take and the part that leaves it (what the board greys out). */
export function pendingSwapSnap(this: Game, p: { invId: string; slotId: string }): Snapshot['pendingSwaps'][number] {
  return {
    invId: p.invId,
    target: p.slotId,
    replacesId: this.board.devices.find((d) => d.slot === p.slotId)?.id ?? null,
  };
}

export function slotSnaps(this: Game): SlotSnap[] {
  return boardSim.boardSlots(this.board).map((s) => slotSnap(this.board, s));
}

function slotSnap(board: Game['board'], s: ReturnType<typeof boardSim.boardSlots>[number]): SlotSnap {
  return {
    id: s.id,
    type: s.type,
    ...(s.size !== undefined && s.size > 0 ? { size: s.size } : {}),
    deviceId: board.devices.find((d) => d.slot === s.id)?.id ?? null,
  };
}

/** One voltage rail: its rating, its state, and the heatsink on it (if any). */
function railSnap(
  spec: (typeof boardSim.BOARD_TIERS)[number]['vrm'],
  st: Game['thermal']['vrm'],
  on: { burnt: boolean; sinkId: string | null },
): VrmSnap {
  return {
    phases: spec.phases,
    ampsPerPhase: spec.ampsPerPhase,
    ripple: spec.ripple,
    tempC: st.tempC,
    loadRatio: st.loadRatio,
    efficiency: st.efficiency,
    throttle: st.throttle,
    unstable: st.unstable,
    burnt: on.burnt,
    errProb: st.errProb,
    heatW: st.heatW,
    throttleC: spec.throttleC,
    unstableC: spec.unstableC,
    damageC: spec.damageC,
    sinkDeviceId: on.sinkId,
  };
}

function loopSnap(thermal: Game['thermal']): BoardSnap['loop'] {
  if (!thermal.loopSide) {
    return null;
  }
  return {
    coolantC: thermal.loopC,
    rejectW: thermal.loopRejectW,
    side: thermal.loopSide,
    flow: thermal.loopFlow,
    hotC: thermal.loopHotC,
    coldC: thermal.loopColdC,
  };
}

export function boardSnap(this: Game): BoardSnap {
  const t = must(boardSim.BOARD_TIERS[this.board.tier], 'board tier');
  const box = must(boardSim.CASE_TIERS[this.board.caseTier], 'case tier');
  const [sink] = boardSim.findDevices(this.board, 'vrm-sink');
  const [ramSink] = boardSim.findDevices(this.board, 'ram-sink');
  const burnt = Boolean(this.board.burnt);
  return {
    tier: t.tier,
    name: t.name,
    caseTier: this.board.caseTier,
    caseName: box.name,
    caseForm: box.form,
    burnt,
    features: { ...t.features },
    slots: this.slotSnaps(),
    vrm: railSnap(t.vrm, this.thermal.vrm, { burnt, sinkId: sink?.id ?? null }),
    vrmSink: sink ? this.deviceSnap(sink) : null,
    ramVrm: railSnap(t.ramVrm, this.thermal.ramVrm, { burnt, sinkId: ramSink?.id ?? null }),
    ramSink: ramSink ? this.deviceSnap(ramSink) : null,
    loop: loopSnap(this.thermal),
    air: AIR_ZONES.map((id) => ({
      id,
      flow: this.thermal.air[id].flow,
      fans: this.thermal.air[id].fans,
      riseC: this.thermal.air[id].riseC,
    })),
  };
}
