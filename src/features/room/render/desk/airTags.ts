// The airflow lens's words (`AirTag`).
import type { Snapshot } from '@/worker/protocol';
import type * as layout from '@/features/board/render/layout/layout';
import * as specs from '@/features/board/sim/specs';
import { deg, mid } from './airMath';
import type { AirLane, AirMountState, AirTag, AirZone, Pt } from './airTypes';

/** Case heat per watt of the cards, as the sim (`CASE_HEAT_C_PER_W`). */
const CASE_HEAT_C_PER_W = 0.05;
/** An area with less than this share of its designed airflow is named on the lens. */
const POOR_AIR = 0.7;

/** The air's one word at the top of the glass: the machine is off, or nothing carries the air through. */
function statusTag(lanes: AirLane[], running: boolean, gl: layout.Rect): AirTag | null {
  const at: Pt = [gl.x + gl.w / 2, gl.y + gl.h * 0.08];
  const warn = (id: string, text: string): AirTag => ({ id, at, text, tone: 'warn', anchor: 'c' });
  if (!running) {
    return { id: 'off', at, text: 'MACHINE OFF: NO AIR MOVES', tone: 'dim', anchor: 'c' };
  }
  const on = lanes.filter((l) => l.state === 'on' && l.local !== true);
  const inN = on.filter((l) => l.intake).length,
    outN = on.filter((l) => !l.intake).length;
  if (inN + outN === 0) {
    return warn('none', 'NO FAN TURNS');
  }
  if (outN === 0) {
    return warn('noexit', 'NO EXHAUST: HOT AIR STAYS IN');
  }
  return inN === 0 ? warn('noin', 'NO INTAKE: THE CASE STARVES') : null;
}

const under = (r: layout.Rect): Pt => [mid(r)[0], r.y + r.h + 260];

function deadTags(mounts: AirMountState[], running: boolean): AirTag[] {
  return mounts
    .filter((m) => m.state === 'dead' && running)
    .map((m) => ({
      id: `dead.${m.id}`,
      at: under(m.rect),
      text: 'FAN OFF',
      tone: 'warn',
      anchor: 'c',
    }));
}

/** The liquid loop: what the radiator gives to the air and how warm the coolant is (a front radiator warms the case with it, a top one blows it out). */
function loopTags(s: Snapshot, mounts: AirMountState[], running: boolean): AirTag[] {
  const loop = s.board?.loop,
    radMount = loop ? mounts.find((m) => m.id === `rad-${loop.side}`) : undefined;
  if (!loop || !radMount || !running) {
    return [];
  }
  const water = loop.flow < 0.05 ? ' · PUMP OFF' : ` · IN ${deg(loop.hotC)} OUT ${deg(loop.coldC)}`;
  const warms = loop.side === 'front' ? ' · WARMS THE CASE' : '';
  return [
    {
      id: 'loop',
      at: under(radMount.rect),
      text: `RAD ${loop.rejectW.toFixed(0)} W · COOLANT ${deg(loop.coolantC)}${water}${warms}`,
      tone: loop.coolantC > 55 ? 'warn' : 'heat',
      anchor: 'c',
      tempC: loop.coolantC,
    },
  ];
}

/** The temperatures at a glance: the room (the sim's constant), the air of the case (the room plus how much the areas' air is warmed) and the PSU's own case. */
function glanceTags(s: Snapshot, zones: AirZone[], gl: layout.Rect): AirTag[] {
  const rises = s.board?.air.map((a) => a.riseC) ?? [];
  let sum = 0;
  for (const rise of rises) {
    sum += rise;
  }
  const caseC = specs.AMBIENT_C + (rises.length > 0 ? sum / rises.length : 0),
    psuZone = zones.find((z) => z.id === 'psu');
  const gy = gl.y - 190; // above the glass, clear of the top fans and radiator
  const tags: AirTag[] = [
    {
      id: 'g.room',
      at: [gl.x + gl.w * 0.16, gy],
      text: `ROOM ${deg(specs.AMBIENT_C)}`,
      tone: 'dim',
      anchor: 'c',
    },
    {
      id: 'g.case',
      at: [gl.x + gl.w * 0.5, gy],
      text: `CASE AIR ${deg(caseC)}`,
      tone: caseC > specs.AMBIENT_C + 12 ? 'warn' : 'heat',
      anchor: 'c',
      tempC: caseC,
    },
  ];
  if (psuZone) {
    tags.push({
      id: 'g.psu',
      at: [gl.x + gl.w * 0.84, gy],
      text: `PSU CASE ${deg(psuZone.tempC)}`,
      tone: psuZone.heat > 0.8 ? 'warn' : 'heat',
      anchor: 'c',
      tempC: psuZone.tempC,
    });
  }
  return tags;
}

/** The area's air as the sim works it out (board/sim/airflow.ts): how well it is ventilated, named when it is poor. */
function zoneTag(z: AirZone): AirTag {
  const { flow } = z;
  const poor = flow !== undefined && flow < POOR_AIR;
  return {
    id: `z.${z.id}`,
    at: [z.rect.x + z.rect.w / 2, z.rect.y - 150],
    text: `${z.label} ${deg(z.tempC)}${poor ? ` · AIR ${Math.round(flow * 100)}%` : ''}`,
    tone: z.heat > 0.8 || poor ? 'warn' : 'heat',
    anchor: 'c',
    tempC: z.tempC,
  };
}

function cardTags(s: Snapshot, running: boolean, gl: layout.Rect): AirTag[] {
  let cardW = 0;
  for (const d of s.devices) {
    if (d.kind === 'gpu' || d.kind === 'npu') {
      cardW += running ? d.powerW : 0;
    }
  }
  if (cardW <= 0) {
    return [];
  }
  return [
    {
      id: 'case',
      at: [gl.x + gl.w / 2, gl.y + gl.h * 0.97],
      text: `CASE +${(cardW * CASE_HEAT_C_PER_W).toFixed(1)}°C FROM CARDS`,
      tone: 'heat',
      anchor: 'c',
    },
  ];
}

export interface TagIn {
  s: Snapshot;
  glass: layout.Rect;
  lanes: AirLane[];
  mounts: AirMountState[];
  zones: AirZone[];
  running: boolean;
}

export function airTags({ s, glass, lanes, mounts, zones, running }: TagIn): AirTag[] {
  const status = statusTag(lanes, running, glass);
  return [
    ...(status ? [status] : []),
    ...deadTags(mounts, running),
    ...loopTags(s, mounts, running),
    ...glanceTags(s, zones, glass),
    ...zones.filter((z) => z.id !== 'psu').map((z) => zoneTag(z)),
    ...cardTags(s, running, glass),
  ];
}
