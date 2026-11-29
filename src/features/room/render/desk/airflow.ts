import * as layout from '@/features/board/render/layout/layout';
import { radiatorSpan } from './props/case';
import { radiatorFit, radiatorGrade, tubeRoutes } from '@/features/board/render/cooler';
import * as airSim from '@/features/board/sim/airflow';
import * as specs from '@/features/board/sim/specs';
import type { AirCtx, AirFan, AirHeat } from '@/core/render/airsource';
import { caseLanes, laneCtx } from './airLanes';
import { localLanes, pickHeat } from './airLocal';
import { airTags } from './airTags';
import type { AirIn, AirLane, AirModel, AirZone, Pt } from './airTypes';

export { airColor, clipPath } from './airMath';
export type { AirIn, AirMount } from './airTypes';

// The airflow lens model: pure data, no drawing (the 3D air takes its words from it, `board/render/three/air/view.ts`). Air comes in at the front fans, crosses the
// board, picks up the heat of every part it passes and leaves at the rear and top fans. One lane per fan; a dead fan, or a case that only takes in
// or only blows out, is flagged. The lanes come from the fans' cables and the temperatures; the zones read the sim's air of each area (`s.board.air`,
// board/sim/airflow.ts) for the zone each part sits in.

/** The sim's airflow area of a heat zone: the zone ids are the device kinds (a part after a dot names a group of them), and the two regulators sit in the north area with the processor. */
const areaOf = (zoneId: string): airSim.AirZoneId | null => {
  if (zoneId === 'vrm' || zoneId === 'rvrm') {
    return 'north';
  }
  const [kind = ''] = zoneId.split('.');
  return airSim.isDeviceKind(kind) ? airSim.zoneOf(kind) : null;
};

function zoneFrom(h: AirHeat, ctx: AirCtx, running: boolean): AirZone {
  const x0 = Math.min(...h.rects.map((r) => r.x)),
    y0 = Math.min(...h.rects.map((r) => r.y));
  const x1 = Math.max(...h.rects.map((r) => r.x + r.w)),
    y1 = Math.max(...h.rects.map((r) => r.y + r.h));
  const area = areaOf(h.id),
    air = area && running ? ctx.s.board?.air?.find((a) => a.id === area) : undefined;
  return {
    id: h.id,
    label: h.label,
    rect: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 },
    rects: h.rects,
    ids: h.ids ?? [],
    heat: h.heat,
    tempC: h.tempC,
    flat: h.flat,
    flow: air?.flow,
    riseC: air?.riseC,
  };
}

/** The heat zones and local fans come from the components themselves (`AIR_SOURCES`): this model knows no part. */
function heatAndFans(i: AirIn, running: boolean): { zones: AirZone[]; localFans: AirFan[] } {
  const ctx: AirCtx = { s: i.s, slots: i.slots, live: running && !i.s.power.tripped };
  const zones: AirZone[] = [];
  const localFans: AirFan[] = [];
  for (const src of i.sources) {
    for (const h of src.heat?.(ctx) ?? []) {
      if (h.rects.length > 0) {
        zones.push(zoneFrom(h, ctx, running));
      }
    }
    localFans.push(...(src.fans?.(ctx) ?? []));
  }
  return { zones, localFans };
}

/** A front radiator breathes room air and gives its heat to it: the air that comes in through it is warm, as warm as the water that heats it. */
function warmIntake(s: AirIn['s'], lanes: AirLane[], running: boolean): void {
  const loop = s.board?.loop;
  const radLane = loop?.side === 'front' ? lanes.find((l) => l.id === 'rad-front') : undefined;
  if (radLane && loop && running && loop.flow > 0.05) {
    radLane.intakeHeat = Math.min(0.85, Math.max(0, (loop.coolantC - specs.AMBIENT_C) / 40));
  }
}

/** The loop's tubes, as the board lays them (pump ports on top of the cooler's head to the radiator's barbs). */
function loopTubes(s: AirIn['s']): [Pt[], Pt[]] | null {
  const loop = s.board?.loop;
  const span = loop ? radiatorSpan(loop.side) : null,
    px = layout.COOLER.x + layout.COOLER.w / 2;
  const grade = radiatorGrade(specs.getSpec(s.devices.find((d) => d.kind === 'radiator')?.spec ?? '')?.visual ?? '');
  return span ? tubeRoutes(radiatorFit(span, px, grade), [px - 120, -520], [px + 120, -520]) : null;
}

/** What breathes where right now. */
export function airflowModel(i: AirIn): AirModel {
  const { s, glass } = i;
  const running = s.powered && !s.power.off;
  const { zones, localFans } = heatAndFans(i, running);
  const ctx = laneCtx(i, running);
  const { lanes, mounts } = caseLanes(i, ctx);
  const tops = i.mounts
    .filter((m) => m.side === 'top' && s.devices.some((d) => d.kind === 'fan' && d.slot === m.id))
    .map((m) => m.rect);
  lanes.push(...localLanes(localFans, ctx, tops));
  pickHeat(lanes, zones);
  warmIntake(s, lanes, running);
  const tags = airTags({ s, glass, lanes, mounts, zones, running });
  return { lanes, zones, tags, mounts, fanArt: localFans, loopTubes: loopTubes(s), box: glass };
}
