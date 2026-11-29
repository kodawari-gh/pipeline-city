// What the airflow view needs to know about a machine (docs/render/air.md), worked out from the layout, the 3D machine's part boxes (`Machine3D.airBodies`)
// and the sim's snapshot. Two parts: the STATIC plan (the case's air, its boxes, its openings and its fans: it changes only when a part is fitted or
// removed, so the flow is solved once for it) and the LIVE parts (`heat.ts`: what is hot, how hot, and the coefficient that moves the heat: they change
// with every snapshot). No Three here: a test builds a plan from the real layout.
import type { Snapshot } from '@/worker/protocol';
import { LAYOUT_CASE, LAYOUT_TIER, PCIE_RAILS, REAR_FAN, REAR_FAN_FITTED } from '../../layout/layout';
import { BOARD_Z, FAN_MAX, REAR_ZC } from '@/features/room/render/three/roomplan';
import { airDomain, boxesOf, psuBay } from './planBoxes';
import { caseFans, localFans, psuFans } from './planFans';
import type { AirBody, AirPlan, PlanVent } from './planTypes';

export type { AirBody, AirPlan, PlanFan, PlanVent } from './planTypes';
export type { PsuBay } from './planBoxes';
export type { AirPart } from './heat';
export { airDomain, psuBay } from './planBoxes';
export { PSU_BANK, UNITS_PER_M } from './planFans';
export { airParts, airReference, psuTempC, surfaceTemps } from './heat';

/** The share of the rear opening's area that passes air (a grille). */
const PSU_GRILLE = 0.7;

/** The rear: a grille, open to the room, where there is no fan (a fitted fan stopped is shut by its own stiffness). */
function rearVents(s: Snapshot): PlanVent[] {
  if (REAR_FAN_FITTED && s.devices.some((x) => x.kind === 'fan' && x.slot === 'rear')) {
    return [];
  }
  const y = -(REAR_FAN.y + REAR_FAN.h / 2),
    r = (Math.min(REAR_FAN.h, FAN_MAX) / 2) * 0.9;
  return [{ id: 'rear', wall: 0, centre: [0, y, REAR_ZC], shape: { r }, open: 0.5 }];
}

/** The expansion slots at the rear, on the board's side: a leak. */
function slotVents(): PlanVent[] {
  const ys = PCIE_RAILS.map((r) => -(r.y + r.h / 2));
  if (ys.length === 0) {
    return [];
  }
  const y0 = Math.min(...ys) - 300,
    y1 = Math.max(...ys) + 300;
  return [
    {
      id: 'slots',
      wall: 0,
      centre: [0, (y0 + y1) / 2, BOARD_Z + 800],
      shape: { hw: Math.max(300, (y1 - y0) / 2), hh: 800 },
      open: 0.12,
    },
  ];
}

/** The front panel and the top are meshes. */
function meshVents(): PlanVent[] {
  const d = airDomain(),
    cy = (d.min[1] + d.max[1]) / 2,
    cz = (d.min[2] + d.max[2]) / 2;
  return [
    {
      id: 'front',
      wall: 1,
      centre: [0, cy, cz],
      shape: { hw: (d.max[1] - d.min[1]) * 0.45, hh: (d.max[2] - d.min[2]) * 0.45 },
      open: 0.12,
    },
    {
      id: 'top',
      wall: 3,
      centre: [(d.min[0] + d.max[0]) / 2, 0, cz],
      shape: { hw: (d.max[0] - d.min[0]) * 0.4, hh: (d.max[2] - d.min[2]) * 0.4 },
      open: 0.06,
    },
  ];
}

/** The supply's own opening: its fan's air leaves by the one in the rear wall. */
function psuVents(s: Snapshot): PlanVent[] {
  const bay = psuBay(s);
  if (!bay?.fan) {
    return [];
  }
  const { y, z, hw, hh } = bay.opening;
  return [{ id: 'psu', wall: 0, centre: [0, y, z], shape: { hw, hh }, open: PSU_GRILLE }];
}

/** The openings in the case's skin: the rear grille where there is no rear fan, the expansion slots, the front's mesh and the top's. */
function ventsOf(s: Snapshot): PlanVent[] {
  return [...rearVents(s), ...slotVents(), ...meshVents(), ...psuVents(s)];
}

function rounded(point: readonly number[]): string {
  return point.map((v) => Math.round(v)).join(',');
}

/** A key that says when the plan must be made again: the layout, the parts fitted and where their boxes are. */
export function planKey(s: Snapshot, bodies: readonly AirBody[]): string {
  return [
    LAYOUT_TIER,
    LAYOUT_CASE,
    s.devices.map((d) => `${d.id}:${d.spec}:${d.slot}`).join(','),
    bodies.map((b) => `${b.id}${rounded(b.min)}${rounded(b.max)}`).join(';'),
  ].join('|');
}

/** The static plan of a machine. */
export function airPlan(s: Snapshot, bodies: readonly AirBody[]): AirPlan {
  const { min, max } = airDomain();
  return {
    key: planKey(s, bodies),
    min,
    max,
    boxes: boxesOf(s, bodies),
    vents: ventsOf(s),
    fans: [...caseFans(s), ...localFans(s, bodies), ...psuFans(s)],
    bodies: [...bodies],
  };
}
