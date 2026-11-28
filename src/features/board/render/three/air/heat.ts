// The live heat of the air's parts (`plan.ts`, docs/render/air.md): what is hot, how hot, and the coefficient that moves the heat, from every snapshot.
import type { Snapshot } from '@/worker/protocol';
import * as specs from '../../../sim/specs';
import { BOARD_Z } from '@/features/room/render/three/roomplan';
import { HOSE_COLD, HOSE_HOT } from '../cooler3d';
import type * as grid from './grid';
import { visualOf } from './planBoxes';
import type { AirPlan } from './planTypes';

type Device = Snapshot['devices'][number];

/** A part that gives its heat to the air (or takes it from the coolant): where it is, how hot it is, and the coefficient that moves the heat. */
export interface AirPart {
  id: string;
  kind: string;
  min: grid.V3;
  max: grid.V3;
  /** The air passes through it (fins, a radiator's core): it heats the air inside its box. Else it heats the air within `reach` of its surface. */
  porous: boolean;
  reach: number;
  /** The temperature of its surface, C (the sim's, less what the cooler's fins lose to the die). */
  tempC: number;
  /** The heat it makes now, W. */
  powerW: number;
  /** The heat transfer coefficient to the air, W per K: the sim's heat over the surface's temperature above the air's (`AIR_REF`). */
  ua: number;
  label: string;
}

/** What a part's surface does to the air now. */
interface Heat {
  porous: boolean;
  tempC: number;
  powerW: number;
  label: string;
}

interface Body {
  id: string;
  kind: string;
  min: grid.V3;
  max: grid.V3;
}

/** The snapshot as the parts' heat reads it. */
interface HeatCtx {
  s: Snapshot;
  /** The case's air temperature (`airReference`). */
  air: number;
  cpu: Device | undefined;
  running: boolean;
}

/** The surface of a heatsink's fins over the room, as a share of the die's rise over the room. */
const FIN_SHARE = 0.7;
const CARD_SHARE = 0.75;
/** The smallest rise over the air the coefficient is worked out against, K: below it the part is as cool as the air. */
const MIN_RISE = 1.5;
/** How far the air round a plain part's surface takes part in the exchange. */
const REACH = 280;

const coefficient = (powerW: number, surfaceC: number, airC: number): number =>
  Math.max(0, powerW) / Math.max(MIN_RISE, surfaceC - airC);

/** The share of the load the supply turns to heat. */
const PSU_LOSS = 0.1;

/** The supply's casing as the 2D lens has it (`board/render/air.ts`): 30 C at idle, up to 33 K more at full load. */
export function psuTempC(s: Snapshot): number {
  let load = 0;
  if (s.powered && !s.power.off) {
    const share = s.power.totalW / Math.max(1, s.power.budgetW);
    load = Math.max(0, Math.min(1, share));
  }
  return 30 + load * 33;
}

/** Is this cooler spec a pump head (an all-in-one loop's) and not an air heatsink? */
const isLiquid = (spec: string): boolean => visualOf(spec) === 'cooler-liquid';

/**
 * The temperature each part shows in the thermal view, by device id: the sim's for the part, or what its surface is where the air meets another (a
 * heatsink's fins, a card's shroud, a radiator's core, the supply's casing: the temperature the air's heat exchange uses, so the glow and the air agree).
 * The loop's parts have none in the sim: a pump head runs at the water that leaves it, each hose at its own water, the radiator at the water's mean.
 */
export function surfaceTemps(s: Snapshot, parts: readonly AirPart[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const d of s.devices) {
    if (Number.isFinite(d.tempC)) {
      m.set(d.id, d.tempC);
    }
  }
  for (const p of parts) {
    if (m.has(p.id)) {
      m.set(p.id, p.tempC);
    }
  }
  const loop = s.board?.loop;
  if (loop) {
    for (const d of s.devices) {
      if (d.kind === 'cooler' && isLiquid(d.spec)) {
        m.set(d.id, loop.hotC);
      }
    }
    m.set(HOSE_HOT, loop.hotC);
    m.set(HOSE_COLD, loop.coldC);
  }
  return m;
}

/** The case's air temperature the coefficients are worked out against: the room's plus the mean rise of the areas. */
export function airReference(s: Snapshot): number {
  const rises = s.board?.air.map((a) => a.riseC) ?? [];
  return specs.AMBIENT_C + (rises.length > 0 ? rises.reduce((a, b) => a + b, 0) / rises.length : 0);
}

/** An air heatsink takes the processor's heat: its fins sit between the die and the air. A pump head is not one: its heat goes into the coolant. */
function coolerHeat(c: HeatCtx, d: Device): Heat | null {
  if (isLiquid(d.spec) || !c.cpu) {
    return null;
  }
  return { porous: true, tempC: c.air + FIN_SHARE * (c.cpu.tempC - c.air), powerW: c.cpu.powerW, label: 'CPU' };
}

const cardHeat = (c: HeatCtx, d: Device): Heat => ({
  porous: true,
  tempC: c.air + CARD_SHARE * (d.tempC - c.air),
  powerW: d.powerW,
  label: d.kind.toUpperCase(),
});

function sinkHeat(c: HeatCtx, vrm: { tempC: number; heatW: number } | undefined, label: string): Heat | null {
  return vrm ? { porous: true, tempC: c.air + FIN_SHARE * (vrm.tempC - c.air), powerW: vrm.heatW, label } : null;
}

/** The water gives its heat to the air that crosses the core: the coefficient is what the sim says the radiator rejects over the water's rise over the air. */
function radiatorHeat(c: HeatCtx): Heat | null {
  const loop = c.s.board?.loop;
  return loop ? { porous: true, tempC: (loop.hotC + loop.coldC) / 2, powerW: loop.rejectW, label: 'RAD' } : null;
}

/** The supply's losses heat the air its fan draws through the unit (the sim has no supply heat: the casing's temperature is the 2D lens's). */
const psuHeat = (c: HeatCtx): Heat => ({
  porous: true,
  tempC: psuTempC(c.s),
  powerW: c.running ? PSU_LOSS * c.s.power.totalW : 0,
  label: 'PSU',
});

/** The heat of a boxed device, by its kind. */
const DEVICE_HEAT: Partial<Record<string, (c: HeatCtx, d: Device) => Heat | null>> = {
  cooler: coolerHeat,
  gpu: cardHeat,
  npu: cardHeat,
  nic: cardHeat,
  'vrm-sink': (c) => sinkHeat(c, c.s.board?.vrm, 'VRM'),
  'ram-sink': (c) => sinkHeat(c, c.s.board?.ramVrm, 'MEM VRM'),
  radiator: radiatorHeat,
  psu: psuHeat,
};

function part(c: HeatCtx, b: Body, o: Heat): AirPart {
  return {
    id: b.id,
    kind: b.kind,
    min: b.min,
    max: b.max,
    reach: o.porous ? 0 : REACH,
    ...o,
    ua: c.running ? coefficient(o.powerW, o.tempC, c.air) : 0,
  };
}

/** The parts of the plan's boxes that give off heat. */
function boxParts(c: HeatCtx, plan: AirPlan): AirPart[] {
  const out: AirPart[] = [];
  for (const b of plan.boxes) {
    const d = c.s.devices.find((x) => x.id === b.id);
    if (!d) {
      continue;
    }
    const heat = DEVICE_HEAT[d.kind]?.(c, d);
    if (heat) {
      out.push(part(c, { id: b.id, kind: d.kind, min: b.min, max: b.max }, heat));
    }
  }
  return out;
}

/** One part for a body that several devices share (the memory sticks, the drive cage): the hottest's temperature and all their heat. */
function groupPart(c: HeatCtx, body: Body | undefined, o: { kind: string; porous: boolean; label: string }): AirPart[] {
  const group = c.s.devices.filter((d) => d.kind === o.kind);
  if (!body || group.length === 0) {
    return [];
  }
  const heat: Heat = {
    porous: o.porous,
    tempC: Math.max(...group.map((d) => d.tempC)),
    powerW: group.reduce((a, d) => a + d.powerW, 0),
    label: o.label,
  };
  return [part(c, body, heat)];
}

/** A processor with no cooler on it: its bare package heats the air next to it. */
function barePart(c: HeatCtx): AirPart[] {
  const { cpu } = c;
  if (!cpu || c.s.devices.some((d) => d.kind === 'cooler')) {
    return [];
  }
  const body: Body = { id: cpu.id, kind: 'cpu', min: [-630, -530, BOARD_Z], max: [630, 530, BOARD_Z + 250] };
  return [part(c, body, { porous: false, tempC: cpu.tempC, powerW: cpu.powerW, label: 'CPU' })];
}

/** The heat of each part now, from the snapshot: `plan`'s bodies say where each part is. */
export function airParts(s: Snapshot, plan: AirPlan): AirPart[] {
  const c: HeatCtx = {
    s,
    air: airReference(s),
    cpu: s.devices.find((d) => d.kind === 'cpu'),
    running: s.powered && !s.power.off,
  };
  const body = (id: string): Body | undefined => plan.bodies.find((b) => b.id === id);
  return [
    ...boxParts(c, plan),
    ...barePart(c),
    ...groupPart(c, body('ram'), { kind: 'ram', porous: false, label: 'RAM' }),
    ...groupPart(c, body('cage'), { kind: 'storage', porous: true, label: 'DRIVES' }),
  ];
}
