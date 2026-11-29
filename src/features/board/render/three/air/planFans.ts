// The fans of the air's static plan (`plan.ts`): the case's on its walls, the parts' own inside it, and the supply's.
import type { Snapshot } from '@/worker/protocol';
import { fanHost } from '../../../sim/board';
import * as specs from '../../../sim/specs';
import { fanMounts } from '@/features/room/render/desk/props/case';
import { gpuFanCount } from '@/features/gpu/render/gpulayout';
import { FAN_MAX, FAN_ZC, REAR_ZC } from '@/features/room/render/three/roomplan';
import { COOLER_AIR } from '../cooler3d';
import { fanDepth } from '../fans3d';
import { psuBay, visualOf } from './planBoxes';
import type { AirBody, PlanFan, V3 } from './planTypes';

type Device = Snapshot['devices'][number];
type Mount = ReturnType<typeof fanMounts>[number];

/** Units to the metre: a millimetre is 23 units. */
export const UNITS_PER_M = 23_000;
/** The speed of the air at a basic fan's face at full speed, metres per second. A fan's `airflow` rating scales it. */
const FAN_FACE_MS = 1.5;

/** A fan spec's `airflow` rating, 1 with none. */
function rateOf(spec: string): number {
  const found = specs.getSpec(spec);
  return found && 'airflow' in found && typeof found.airflow === 'number' ? found.airflow : 1;
}
const flowOf = (r: number, airflow: number): number => FAN_FACE_MS * UNITS_PER_M * airflow * Math.PI * r * r;

/** The wall fan of a case mount: the front fans blow in at the east wall, the top fans and the rear fan draw out through the top and the west wall. */
function mountFan(m: Mount, base: { id: string; bank: string; r: number; q: number }): PlanFan {
  const cy = -(m.rect.y + m.rect.h / 2),
    cx = m.rect.x + m.rect.w / 2;
  if (m.side === 'front') {
    return { ...base, kind: 'wall', wall: 1, centre: [0, cy, FAN_ZC], into: true };
  }
  if (m.side === 'top') {
    return { ...base, kind: 'wall', wall: 3, centre: [cx, 0, FAN_ZC], into: false };
  }
  return { ...base, kind: 'wall', wall: 0, centre: [0, cy, REAR_ZC], into: false };
}

/** The side of the case the radiator is on, or null with none. */
function radiatorSide(s: Snapshot): 'front' | 'top' | null {
  const rad = s.devices.find((d) => d.kind === 'radiator');
  if (!rad) {
    return null;
  }
  return rad.slot === 'rad-front' ? 'front' : 'top';
}

/** The case fans' discs on the walls, with the fans fitted on them: the radiator's side keeps its fans, which then work through the radiator's core. */
export function caseFans(s: Snapshot): PlanFan[] {
  const out: PlanFan[] = [],
    radSide = radiatorSide(s);
  for (const m of fanMounts()) {
    const d = s.devices.find((x) => x.kind === 'fan' && x.slot === m.id);
    if (!d) {
      continue;
    }
    const dia = Math.min(m.side === 'top' ? m.rect.w : m.rect.h, FAN_MAX),
      r = (dia / 2) * 0.96,
      bank = m.side === radSide ? `radiator:${m.id}` : `case:${m.id}`;
    const q = flowOf(r, rateOf(d.spec));
    out.push(mountFan(m, { id: m.id, bank, r, q }));
  }
  return out;
}

/** An inner fan of a part: its flow from its radius and its rating. */
function innerFan(o: {
  id: string;
  bank: string;
  at: V3;
  axis: 0 | 1 | 2;
  dir: 1 | -1;
  r: number;
  airflow: number;
}): PlanFan {
  const { id, bank, at, axis, dir, r, airflow } = o;
  return { id, bank, kind: 'inner', at, axis, dir, r, q: flowOf(r, airflow) };
}

const fansOf = (s: Snapshot, host: string): Device[] =>
  s.devices.filter((d) => d.kind === 'fan' && fanHost(d.slot) === host);

/** The tower cooler's fans, on the west and the east face of its stack. */
function towerFans(fans: readonly Device[]): PlanFan[] {
  const t = COOLER_AIR.tower,
    D = fanDepth(120),
    r = (t.fan / 2) * 0.96,
    cy = -(t.y + t.h / 2);
  return fans.map((f) => {
    const spot = Number(f.slot.slice(f.slot.lastIndexOf('.fan') + 4)),
      at: V3 = [spot ? t.x - D / 2 : t.x + t.w + D / 2, cy, t.zc];
    return innerFan({ id: f.id, bank: 'cooler', at, axis: 0, dir: -1, r, airflow: rateOf(f.spec) });
  });
}

/** The cooler's fans, by its look (a pump head has none of its own). */
function coolerFans(s: Snapshot, d: Device): PlanFan[] {
  const visual = visualOf(d.spec),
    fans = fansOf(s, d.slot),
    [first] = fans;
  if (visual === 'cooler-tower') {
    return towerFans(fans);
  }
  if (visual !== 'cooler-stock' || !first) {
    return [];
  }
  const r = (COOLER_AIR.stock.fan / 2) * 0.96,
    at: V3 = [0, 0, COOLER_AIR.stock.z1 + fanDepth(92) / 2];
  return [innerFan({ id: first.id, bank: 'cooler', at, axis: 2, dir: -1, r, airflow: rateOf(first.spec) })];
}

/** The fan on a regulator's sink. */
function sinkFans(s: Snapshot, d: Device, b: AirBody): PlanFan[] {
  const [f] = fansOf(s, d.slot);
  if (!f) {
    return [];
  }
  const r = Math.min(b.max[0] - b.min[0], b.max[1] - b.min[1]) * 0.45,
    at: V3 = [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, b.max[2] - 120],
    bank = d.kind === 'vrm-sink' ? 'vrm' : 'ramvrm';
  return [innerFan({ id: f.id, bank, at, axis: 2, dir: -1, r, airflow: rateOf(f.spec) })];
}

/** A card's fans: it stands with them on its underside, blowing up into its fins (a neural card has a passive sink: no fan of its own). */
function cardFans(d: Device, b: AirBody): PlanFan[] {
  const n = gpuFanCount(visualOf(d.spec)),
    len = (b.max[0] - b.min[0]) / n,
    r = Math.min(len, b.max[2] - b.min[2]) * 0.46,
    y = b.min[1] + 0.2 * (b.max[1] - b.min[1]),
    z = (b.min[2] + b.max[2]) / 2;
  return Array.from({ length: n }, (_, k) => {
    const at: V3 = [b.min[0] + (k + 0.5) * len, y, z];
    return innerFan({ id: `${d.id}.fan${k}`, bank: `gpu:${d.slot}`, at, axis: 1, dir: 1, r, airflow: 1.5 });
  });
}

/** The fans of one part. */
function partFans(s: Snapshot, d: Device, b: AirBody | undefined): PlanFan[] {
  if (d.kind === 'cooler') {
    return coolerFans(s, d);
  }
  if (!b) {
    return [];
  }
  if (d.kind === 'vrm-sink' || d.kind === 'ram-sink') {
    return sinkFans(s, d, b);
  }
  return d.kind === 'gpu' ? cardFans(d, b) : [];
}

/** The fans of the parts, by the part's box: the cooler's, the two regulators' sinks, the cards'. */
export function localFans(s: Snapshot, bodies: readonly AirBody[]): PlanFan[] {
  return s.devices.flatMap((d) =>
    partFans(
      s,
      d,
      bodies.find((x) => x.id === d.id),
    ),
  );
}

/** The id the supply's fan speed is published under (the lens turns it: the 3D machine has no fan of its own for it). */
export const PSU_BANK = 'psu';

/** The supply's fan: a wall fan on the floor under its unit, blowing the room's air up into it. */
export function psuFans(s: Snapshot): PlanFan[] {
  const bay = psuBay(s);
  if (!bay?.fan) {
    return [];
  }
  const r = bay.fan.r * 0.96;
  return [
    {
      id: `${bay.id}.fan`,
      bank: PSU_BANK,
      kind: 'wall',
      wall: 2,
      centre: [bay.fan.x, 0, bay.fan.z],
      r,
      into: true,
      q: flowOf(r, 1),
    },
  ];
}
