// The two regulators of a board (the CPU's and the memory's), their sinks, the sinks' fans and the power connectors.

import type { Rect } from './base';
import { HDR1, R, SINK_FAN, SINK_FAN_RIM } from './geoBase';
import type { Spec } from './tierSpecs';

const VRM_PITCH = 380,
  VRM_BW = 340,
  VRM_BH = 470;
const DRAM_PITCH = 225;
const DRAM_BW = 160,
  DRAM_BH = 300;
const CLEAR = SINK_FAN_RIM + 30;
/** The stock cooler's shroud reaches 1090 north of the CPU (cooler3d.ts). */
const SHROUD_N = -1090;
/** The memory bank's west edge is at least this far east of the core regulator's east end. */
const BANK_GAP = 90;

/** CPU VRM: phases over the CPU (centred, or `vdx` east of it), the PWM controller at the west end. */
export function cpuVrm(s: Spec): {
  pwm: Rect;
  vrm: Rect;
  vrmPhases: Rect[];
  vrmSink: Rect;
  vrmLed: { x: number; y: number };
  vrmRailY: number;
} {
  const vx0 = -(s.phases * VRM_PITCH) / 2 + 20 + (s.vdx ?? 0),
    vy = -1700 - (s.vdy ?? 0);
  const vrmPhases = Array.from({ length: s.phases }, (_, i) => R(vx0 + i * VRM_PITCH, vy, VRM_BW, VRM_BH));
  const pwm = R(vx0 - 390, vy + 110, 210, 210); // (the 120 between it and the first phase and the 60 more carry the controller's lanes to the phases)
  const vrm = R(pwm.x - 90, vy - 100, vx0 + s.phases * VRM_PITCH - (pwm.x - 90) + 20, 650);
  // (its sink covers the power stages and the chokes: it stands on the stages, and clears the chokes)
  const vrmSink = R(vx0 - 10, vy + 18, s.phases * VRM_PITCH - 20, 360);
  return { pwm, vrm, vrmPhases, vrmSink, vrmLed: { x: pwm.x + 105, y: pwm.y - 62 }, vrmRailY: vy - 52 };
}

/** The memory bank's west edge: the tier's own, or clear of the core regulator. */
export const bankWest = (s: Spec, vrm: Rect): number => Math.max(s.bank.x, vrm.x + vrm.w + BANK_GAP);

/** Memory VRM above the bank (west edge `x0`, north end `top0`), its rail y just above the sockets' north ends. */
export function memVrm(
  s: Spec,
  { x0, top0 }: { x0: number; top0: number },
): {
  dvrm: Rect;
  dPhases: Rect[];
  dSink: Rect;
  vdimmY: number;
  dRailY: number;
  dpwm: Rect;
  dpwmWest: boolean;
} {
  const vdimmY = top0 - 130;
  const dy = vdimmY - 90 - DRAM_BH;
  const dPhases = Array.from({ length: s.dphases }, (_, i) => R(x0 + 40 + i * DRAM_PITCH, dy, DRAM_BW, DRAM_BH));
  const dvrm = R(x0, dy - 120, s.dphases * DRAM_PITCH + 80, 440);
  const dpwmWest = s.tier < 2; // the bigger boards' regulators have the CPU's regulator close on their west side: the controller stands east of them
  const dpwm = dpwmWest ? R(x0 - 290, dy + 150, 210, 210) : R(dvrm.x + dvrm.w + 40, dy + 150, 210, 210);
  const dSink = R(x0 + 20, dy + 18, s.dphases * DRAM_PITCH + 40, 230);
  return { dvrm, dPhases, dSink, vdimmY, dRailY: dy - 70, dpwm, dpwmWest };
}

type CpuVrm = ReturnType<typeof cpuVrm>;
type MemVrm = ReturnType<typeof memVrm>;

/** The 8-pin and the 24-pin, and the x of the memory sink fan's header. */
export function powerPlugs(
  s: Spec,
  { cpu, mem }: { cpu: CpuVrm; mem: MemVrm },
): { cpw: Rect; atx: Rect; ramFanX: number } {
  const { dpwm } = mem;
  const cpw = R(cpu.vrm.x - 10, s.bd.y + 90, 520, 234); // the 24-pin's cavity pitch: 110 across, 87 down
  // the 24-pin's top row of pins is level with the memory regulator's input rail, so the 12 V run to it is straight
  const atx = R(s.bd.x + s.bd.w - 300, mem.dRailY - 66, 300, 1100);
  // the memory sink fan's header: a vertical row beside its controller, on the side away from the phases
  const ramFanX = mem.dpwmWest ? dpwm.x - 100 - HDR1 : dpwm.x + dpwm.w + 100;
  return { cpw, atx, ramFanX };
}

/**
 * The sinks' fan squares, wider than the sinks: the CPU sink's at its west end, toward the rear I/O as real boards have it, east of the
 * 8-pin's plug, on the board, north of the stock cooler's shroud; the memory sink's west of the 24-pin, clear of its header, north of the
 * sticks' tops (it overhangs the sink's north side) (each keeps its housing's rim and 30 more clear of them: `CLEAR`)
 */
export function sinkFans(
  s: Spec,
  parts: { cpu: CpuVrm; mem: MemVrm; plugs: ReturnType<typeof powerPlugs>; top0: number },
): { vrmFan: Rect; dFan: Rect } {
  const { vrmSink } = parts.cpu,
    { dSink, dpwmWest } = parts.mem,
    { cpw, atx, ramFanX } = parts.plugs;
  const half = SINK_FAN / 2,
    out = half + CLEAR;
  const vcx = Math.max(vrmSink.x + SINK_FAN_RIM + half, cpw.x + cpw.w + out),
    vcy = Math.min(Math.max(vrmSink.y + vrmSink.h / 2, s.bd.y + 40 + half), SHROUD_N - out);
  const middle = dSink.x + dSink.w / 2;
  const dcx = dpwmWest
    ? Math.max(Math.min(middle, atx.x - out), ramFanX + HDR1 + out)
    : Math.min(middle, atx.x - out, ramFanX - out);
  // (the housing stands over the sockets' latches, so it keeps clear of the sticks only; on the mini-ITX its rim overhangs the board's top
  // edge by 4 mm: the bank cannot move south, its south end is level with the SATA lanes)
  return {
    vrmFan: R(vcx - half, vcy - half, SINK_FAN, SINK_FAN),
    dFan: R(dcx - half, parts.top0 - out - half, SINK_FAN, SINK_FAN),
  };
}
