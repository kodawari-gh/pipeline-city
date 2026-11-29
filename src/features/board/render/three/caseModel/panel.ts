// The outer side panel's sheet and glass (case3d.ts).
import { Mesh, ShapeGeometry } from 'three';
import { WINDOW_CUTS, caseWindow } from '@/features/room/render/shell/casedecor';
import { CASE } from '../../layout/layout';
import { FRONT, outlinePts, shapeOf, SIDE_T, slab } from '../casekit3d';
import { doorInner } from '../casetray3d';
import type * as ctxTypes from './ctx';
import { glassMat, OEM_BEZEL } from './looks';
import type * as lowerTypes from './lower';

/** The window's corner radius. */
export const windowRadius = (kind: ctxTypes.CaseCtx['kind']): number => (kind === 'gamer' || kind === 'show' ? 24 : 50);

/** The outer side panel: one sheet with the window cut out (the Mini's is solid), and its glass. */
export function sidePanel(c: ctxTypes.CaseCtx, lower: lowerTypes.LowerPanel): Mesh | null {
  const { kind, L, side, body, f } = c,
    C = CASE;
  const win = kind === 'oem' ? null : caseWindow(kind);
  const winPts = win ? outlinePts(win, windowRadius(kind), WINDOW_CUTS[kind]) : null;
  // (the Mini's plastic front wraps round the front edge: its sheet stops short of it)
  const sheet = kind === 'oem' ? outlinePts({ ...C, w: C.w - OEM_BEZEL }, L.rad) : c.outer();
  const holes = [...(winPts ? [winPts] : []), outlinePts(lower.intake, 16)];
  side.add(slab(shapeOf(sheet, holes), f.z1, FRONT, body, 14));
  const inside = kind === 'oem' ? { ...C, w: C.w - OEM_BEZEL } : C;
  doorInner(side, inside, { rad: L.rad, cuts: c.cuts, m: body, hooks: c.hooks });
  if (!winPts || !L.glass) {
    return null;
  }
  const glass = new Mesh(new ShapeGeometry(shapeOf(winPts), 6), glassMat(L.glass.tint));
  glass.position.z = FRONT - SIDE_T / 2;
  glass.castShadow = false;
  // (no painted streaks, as the 2D has: the glass shows the room's own light, the window by day, the lamps and the city at night)
  side.add(glass);
  return glass;
}
