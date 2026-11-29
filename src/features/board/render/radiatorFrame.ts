import * as layout from './layout/layout';
import type * as caseProps from '../../room/render/desk/props/case';

// Where a radiator sits on a side of the case (docs/render/board.md "Cooler"): its frame, core, tanks and tube ports. Geometry only:
// the 2D art is in radiatorArt.ts and the tubes in tubes.ts.

export type Pt = [number, number];

/**
 * A radiator on a side of the case (`mount`: the box round that side's fans, `radiatorSpan`), the end of it the tubes come to (`end`: the start
 * tank, or the far one: north / west for a top mount) and its core's thickness (`t`, `RAD_T` by grade).
 */
export interface RadiatorFit {
  mount: caseProps.FanMount;
  end: 'start' | 'end';
  t: number;
}

/**
 * A radiator's frame, seen edge-on: `L` long along the fans, `S` across them, `P(u, v)` the world point `u` along it and `v` across it from the
 * fans' outboard face, `rect(at, size)` the box from the frame point `at` (u, v) spanning `size` (along, across). The fans fill v 0..S at their
 * mounts; the radiator stands inboard of them (`radiatorCore`) and its end tanks reach past them (u -TANK..0 and L..L + TANK).
 */
export interface Frame {
  L: number;
  S: number;
  P: (u: number, v: number) => Pt;
  rect: (at: Pt, size: Pt) => layout.Rect;
  inward: Pt;
}

/** A radiator's end tank: how far it reaches past the fans at each end. */
export const TANK = layout.RAD_TANK;

/** Where the radiator's core is across its frame: from its face against the fans (`v0`) to its inboard face (`v1`). */
export const radiatorCore = (f: RadiatorFit): { v0: number; v1: number } => {
  const S = f.mount.side === 'top' ? f.mount.rect.h : f.mount.rect.w;
  return { v0: S + layout.RAD_GAP, v1: S + layout.RAD_GAP + f.t };
};

/** The radiator itself seen edge-on: its core and its two end tanks (which stand 10 proud of the core's faces), without the fans or the fittings. */
export function radiatorRect(f: RadiatorFit): layout.Rect {
  const { v0, v1 } = radiatorCore(f),
    fr = frameOf(f.mount, f.end);
  return fr.rect([-TANK, v0 - 10], [fr.L + 2 * TANK, v1 - v0 + 20]);
}

/** The fans of a radiator's side along its frame: `count` mounts of the case's fan size, evenly from one end to the other (`FAN_LEN`). */
export function radiatorFanUs(L: number, count: number): number[] {
  const len = Math.min(layout.FAN_LEN, L),
    pitch = count > 1 ? (L - len) / (count - 1) : 0;
  return Array.from({ length: count }, (_, k) => k * pitch);
}

/** The way from a side's fans into the case. */
const INWARD: Record<caseProps.FanMount['side'], Readonly<Pt>> = { top: [0, 1], front: [-1, 0], rear: [1, 0] };

/** The world point `u` along a side's mount and `v` across it from its outboard face. */
function pointOn(m: caseProps.FanMount, u: number, v: number): Pt {
  const r = m.rect;
  if (m.side === 'top') {
    return [r.x + u, r.y + v];
  }
  if (m.side === 'front') {
    return [r.x + r.w - v, r.y + u];
  }
  return [r.x + v, r.y + u];
}

export function frameOf(m: caseProps.FanMount, end: 'start' | 'end'): Frame {
  const r = m.rect,
    top = m.side === 'top',
    L = top ? r.w : r.h,
    S = top ? r.h : r.w,
    flip = top && end === 'end';
  const at = (u: number, v: number): Pt => pointOn(m, flip ? L - u : u, v);
  return {
    L,
    S,
    P: at,
    rect: ([u, v], [du, dv]) => {
      const a = at(u, v),
        b = at(u + du, v + dv);
      return { x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(a[0] - b[0]), h: Math.abs(a[1] - b[1]) };
    },
    inward: [...INWARD[m.side]],
  };
}

/** Where each grade stands in `RAD_T` and `FIN_PITCH`. */
export const GRADE_INDEX = { 1: 0, 2: 1, 3: 2 } as const;

/**
 * A radiator of this grade on a side (`m`, `radiatorSpan`), taking the tubes at the tank nearer the pump (a top radiator has a tank at each end;
 * a front one takes them at its north end).
 */
export function radiatorFit(m: caseProps.FanMount, pumpX: number, grade: 1 | 2 | 3 = 2): RadiatorFit {
  const t = layout.RAD_T[GRADE_INDEX[grade]];
  if (m.side !== 'top') {
    return { mount: m, end: 'start', t };
  }
  const r = m.rect;
  return {
    mount: m,
    end: Math.abs(pumpX - (r.x - TANK / 2)) <= Math.abs(pumpX - (r.x + r.w + TANK / 2)) ? 'start' : 'end',
    t,
  };
}

/** Where the two tubes meet the radiator: the tips of the barbs on the inboard face of its tank (the first nearer the tank's outer end), and the way the tubes arrive. */
export function radiatorPorts(f: RadiatorFit): { tips: [Pt, Pt]; base: [Pt, Pt]; inward: Pt } {
  const fr = frameOf(f.mount, f.end),
    { v1 } = radiatorCore(f),
    us = [-TANK + 110, -TANK + 290] as const;
  return {
    tips: [fr.P(us[0], v1 + 40), fr.P(us[1], v1 + 40)],
    base: [fr.P(us[0], v1 - 4), fr.P(us[1], v1 - 4)],
    inward: fr.inward,
  };
}

/** A radiator's fin pitch by grade (1.6, 1.3 and 1.1 mm: 16, 20 and 23 fins an inch), in 2D and 3D. */
export const FIN_PITCH = [36, 30, 26] as const;

/** The look of a radiator by its grade (1 slim, 2 thick, 3 big): its core's thickness (`RAD_T`) and its fin pitch. */
export const radiatorGrade = (visual: string): 1 | 2 | 3 => {
  if (visual === 'radiator-big') {
    return 3;
  }
  return visual === 'radiator-thick' ? 2 : 1;
};
