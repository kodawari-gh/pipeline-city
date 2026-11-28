import * as airsource from '@/core/render/airsource';
import { getSpec } from '../sim/specs';
import { CASE, GEO, PSU, PSU_REAR_FAN, PSU_UNIT, RAM_SINK, REAR_FAN, VRM_SINK } from './layout/layout';
import { psuFanRect, sinkFanRect } from './devices';

/** The PSU's fan, when the fitted PSU has one. */
function psuFan(c: airsource.AirCtx): airsource.AirFan | null {
  const psuDev = c.s.devices.find((d) => d.kind === 'psu');
  const spec = psuDev ? getSpec(psuDev.spec) : undefined;
  if (spec?.kind !== 'psu' || !spec.fan) {
    return null;
  }
  // the PSU draws air from under the case, through its shroud, and blows it out the rear (west) wall's grille
  // the case is seen from the side: the fan sits in the PSU's bottom face, so it shows edge-on (a slab along the floor), not as a round face
  const below = CASE.y + CASE.h + 700,
    exit = REAR_FAN.x - 700;
  const slab = psuFanRect(),
    fx = slab.x + slab.w / 2,
    y = PSU_REAR_FAN ? PSU_REAR_FAN.y + PSU_REAR_FAN.h / 2 : PSU_UNIT.y + PSU_UNIT.h * 0.55;
  return {
    id: 'psu',
    rect: PSU,
    edge: [slab],
    path: [
      [fx, below],
      [fx, slab.y + slab.h],
      [fx, y],
      [fx - 500, y],
      [exit + 400, y],
      [exit, y],
    ],
  };
}

const SINK_FANS = [
  ['vrm', 'vrm-sink', VRM_SINK],
  ['ramvrm', 'ram-sink', RAM_SINK],
] as const;

/** The fan of one regulator heatsink, when its housing holds one. */
function sinkFan(c: airsource.AirCtx, [id, kind, rect]: (typeof SINK_FANS)[number]): airsource.AirFan | null {
  const d = c.s.devices.find((x) => x.kind === kind);
  // no fan in the housing
  if (!d || !c.s.devices.some((f) => f.kind === 'fan' && f.slot.startsWith(`${d.slot}.fan`))) {
    return null;
  }
  // the fan (flat in its housing over the fins, seen face-on) blows down into them; the air runs west ALONG the fin channels and out the
  // sink's west end, toward the rear exhaust (not out of the picture, not onto the processor)
  const f = sinkFanRect(kind),
    cx = f.x + f.w / 2,
    cy = f.y + f.h / 2,
    y = rect.y + rect.h / 2,
    exit = REAR_FAN.x - 700,
    exitY = REAR_FAN.y + REAR_FAN.h / 2;
  return {
    id,
    rect,
    rotor: { x: cx, y: cy, r: f.w * 0.46, blades: 7 },
    path: [
      [cx, cy],
      [cx, y],
      [rect.x - 60, y],
      [exit + 500, exitY],
      [exit, exitY],
    ],
  };
}

/**
 * The board and what hangs on it: the PSU (heat from its load: the sim has no PSU heat), the two voltage regulators (one shape per fitted phase,
 * hot against their own throttle point), and the fans of the PSU and of the two regulators' heatsinks (`psu`, `vrm`, `ramvrm` in `fanBank`,
 * spun by live.ts; a heatsink fan blows along its fins toward the rear exhaust). The case fans and the radiator's are the case's streams in the airflow model itself.
 * A fan part makes no heat: it is the stream of the mount or the heatsink it sits on.
 */
export const boardAir: airsource.AirSource = {
  id: 'board',
  kinds: ['psu', 'vrm-sink', 'ram-sink', 'radiator', 'fan'],
  heat(c) {
    const out: airsource.AirHeat[] = [];
    const psu = c.s.devices.find((d) => d.kind === 'psu');
    if (psu) {
      const load = c.live ? Math.max(0, Math.min(1, c.s.power.totalW / Math.max(1, c.s.power.budgetW))) : 0;
      out.push({ id: 'psu', label: 'PSU', rects: [PSU], ids: ['psu'], tempC: 30 + load * 33, heat: load * 0.6 });
    }
    for (const [id, label, v, phases] of [
      ['vrm', 'VRM', c.s.board?.vrm, GEO.vrmPhases],
      ['rvrm', 'MEM VRM', c.s.board?.ramVrm, GEO.dPhases],
    ] as const) {
      if (v === undefined) {
        continue;
      }
      const rects = phases.slice(0, v.phases);
      if (rects.length > 0) {
        out.push({
          id,
          label,
          rects,
          flat: true,
          tempC: v.tempC,
          heat: c.live ? airsource.clampHeat((v.tempC - 30) / Math.max(10, v.throttleC - 30)) : 0,
        });
      }
    }
    return out;
  },
  fans(c) {
    return [psuFan(c), ...SINK_FANS.map((f) => sinkFan(c, f))].filter((f) => f !== null);
  },
};
