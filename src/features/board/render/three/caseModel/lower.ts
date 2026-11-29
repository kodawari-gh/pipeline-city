// Where the details of the outer side panel's lower part go (case3d.ts): over the basement, its intake on the shroud's vent span, the maker's
// mark over the supply's cover.
import type * as geometryTypes from '@/core/render/three/geometry';
import { CASE_LOOK } from '@/features/room/render/desk/props/case';
import { LAYOUT_CASE, PSU } from '../../layout/layout';
import { basementPlan } from '../basement3d';

export interface LowerPanel {
  /** The intake, a real opening under a punched sheet. */
  intake: geometryTypes.RectLike;
  /** The plain sheet over the supply's cover: its right end and its middle (layout x and y). */
  right: number;
  cy: number;
  /** The debossed maker's lockup on the plain sheets: right-aligned over the supply's cover, about 45 mm long. */
  debossAt: geometryTypes.RectLike;
  /** The count of vent slots along the top strip. */
  nv: number;
}

export function lowerPanel(): LowerPanel {
  const plan = basementPlan(),
    intake = { x: plan.vent.x - 60, y: plan.top + 60, w: plan.vent.w + 120, h: plan.floor - plan.top - 120 };
  const area = {
    x: PSU.x + 120,
    y: plan.top + 60,
    w: plan.vent.x - 260 - (PSU.x + 120),
    h: plan.floor - plan.top - 120,
  };
  const right = area.x + area.w,
    cy = area.y + area.h / 2;
  const dw = Math.min(area.w - 100, 1040),
    debossAt = { x: right - 120 - dw, y: cy - dw / 8, w: dw, h: dw / 4 };
  const nv = CASE_LOOK[LAYOUT_CASE]?.vents ?? 16;
  return { intake, right, cy, debossAt, nv };
}
