import { TIER_GEO } from '@/features/board/render/layout/boardlayout';
import * as layout from '@/features/board/render/layout/layout';

// Where things mount in the PC case: the fans, the radiators, the fan hub's headers and the board's standoffs. Geometry only.

/**
 * The front intake fans' places, in front of the drive cage: the sim's count of one size of fan (`FRONT_FAN_COUNT`, `FAN_LEN`), stacked from
 * under the top, a radiator's end tank under it; the Mini's stack starts under the bay covers on its face.
 */
export function frontFanRects(): layout.Rect[] {
  const gl = layout.CASE_GLASS,
    east = gl.x + gl.w,
    n = layout.FRONT_FAN_COUNT[layout.LAYOUT_CASE] ?? 1,
    gap = 20;
  const y0 = layout.LAYOUT_CASE === 0 ? layout.CASE.y + layout.MINI_FAN_Y : layout.CASE_IN.y + 40 + layout.RAD_TANK;
  const w = layout.FAN_W,
    x = east - 170 - 20 - w;
  return Array.from({ length: n }, (_, k) => ({
    x,
    y: y0 + k * (layout.FAN_LEN + gap),
    w,
    h: layout.FAN_LEN,
  }));
}

export interface FanMount {
  /** The sim's mount id (`caseMounts` in the sim's specs): `front0..`, `top0..`, `rear`. A radiator's slot is `rad-<id>`, the fan's cable `fan:<id>`. */
  id: string;
  side: 'front' | 'top' | 'rear';
  rect: layout.Rect;
}

/** Every fan mount of the case, in the sim's order (front, top, rear): the same order as `fanStubs` and `hubHeaders`. */
export function fanMounts(): FanMount[] {
  return [
    ...frontFanRects().map((rect, k) => ({ id: `front${k}`, side: 'front' as const, rect })),
    ...layout.TOP_FANS.map((rect, k) => ({ id: `top${k}`, side: 'top' as const, rect })),
    ...(layout.REAR_FAN_FITTED ? [{ id: 'rear', side: 'rear' as const, rect: layout.REAR_FAN }] : []),
  ];
}

/**
 * What a radiator on a side of the case covers: every fan mount of that side, as one mount (`id` is the side, `rect` the box round all of them).
 * Null when the case has no mount there. The sim's slot is `rad-<side>`; `ids` are the mounts it takes the fans of, in order along the side.
 */
export function radiatorSpan(side: 'front' | 'top'): (FanMount & { ids: string[] }) | null {
  const ms = fanMounts().filter((m) => m.side === side);
  if (ms.length === 0) {
    return null;
  }
  const x0 = Math.min(...ms.map((m) => m.rect.x)),
    y0 = Math.min(...ms.map((m) => m.rect.y));
  const x1 = Math.max(...ms.map((m) => m.rect.x + m.rect.w)),
    y1 = Math.max(...ms.map((m) => m.rect.y + m.rect.h));
  return {
    id: side,
    side,
    rect: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 },
    ids: ms.map((m) => m.id),
  };
}

/**
 * The room a radiator takes on a side: the box round that side's fans, grown by an end tank past each end (`RAD_TANK`) and by the room inboard
 * of the fans (`RAD_ROOM`). A radiator's drop target. Null when the case has no mount there.
 */
export function radiatorBay(side: 'front' | 'top'): layout.Rect | null {
  const r = radiatorSpan(side)?.rect;
  if (!r) {
    return null;
  }
  return side === 'top'
    ? { x: r.x - layout.RAD_TANK, y: r.y, w: r.w + 2 * layout.RAD_TANK, h: r.h + layout.RAD_ROOM }
    : {
        x: r.x - layout.RAD_ROOM,
        y: r.y - layout.RAD_TANK,
        w: r.w + layout.RAD_ROOM,
        h: r.h + 2 * layout.RAD_TANK,
      };
}

/** Where each case fan's cable leaves it: a short stub into the gap beside the fan (front fans below, top fans east, the rear fan below), that goes behind the tray. */
export function fanStubs(): { x: number; y: number; dx: number; dy: number }[] {
  return [
    ...frontFanRects().map((r) => ({ x: r.x + r.w / 2, y: r.y + r.h, dx: 0, dy: 1 })),
    ...layout.TOP_FANS.map((r) => ({ x: r.x + r.w, y: r.y + r.h / 2, dx: 1, dy: 0 })),
    ...(layout.REAR_FAN_FITTED
      ? [
          {
            x: layout.REAR_FAN.x + layout.REAR_FAN.w / 2,
            y: layout.REAR_FAN.y + layout.REAR_FAN.h,
            dx: 0,
            dy: 1,
          },
        ]
      : []),
  ];
}

/** The hub's fan headers, left to right along its top edge (one per case fan). */
export function hubHeaders(): { x: number; y: number }[] {
  const n = fanStubs().length,
    h = layout.FAN_HUB,
    pitch = Math.min(130, (h.w - 300) / Math.max(1, n - 1));
  return Array.from({ length: n }, (_, i) => ({
    x: h.x + h.w - 100 - (n - 1 - i) * pitch,
    y: h.y,
  }));
}

/** The standoff positions of the case: every mounting hole of every board tier it takes (no duplicates). */
export function standoffs(): [number, number][] {
  const seen = new Set<string>(),
    out: [number, number][] = [];
  for (const tier of TIER_GEO.slice(0, layout.LAYOUT_CASE + 1)) {
    for (const [x, y] of tier.holes) {
      if (!seen.has(`${x},${y}`)) {
        seen.add(`${x},${y}`);
        out.push([x, y]);
      }
    }
  }
  return out;
}
