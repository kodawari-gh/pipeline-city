// The rear wall (casedetail3d.ts): its openings, the I/O opening's lip, the blank slot covers, the retention bar and the exhaust's grille.
import { CircleGeometry, Group, Mesh } from 'three';
import type * as threeTypes from 'three';
import { FAN_SCREW, fanSides } from '@/core/render/three/geometry';
import { BOARD_Z, FAN_MAX, REAR_ZC } from '@/features/room/render/three/roomplan';
import type { CaseKind } from '@/features/room/render/shell/casedecor';
import { geoOf } from '../../layout/boardlayout';
import { CASE, LAYOUT_CASE, REAR_FAN, REAR_FAN_FITTED, WALL_T } from '../../layout/layout';
import { basementPlan, psuOpening } from '../basement3d';
import { BRACKET_TOP, bracketSpan, slotBlank } from '../card3d';
import { perfMat, screws, thumbscrews, wallCircle, wallX } from '../casekit3d';
import type * as casekit3dTypes from '../casekit3d';
import { boxW, kindTone, plateSpan, steel } from './common';
import type * as commonTypes from './common';

/** The slot blanks' finish by kind: bare zinc in the Mini, painted to match the body in the others. */
export const SLOT_BLANK: Record<CaseKind, number> = {
  oem: 0xa3_a6_9f,
  matte: 0x1c_1d_22,
  gamer: 0x23_28_38,
  show: 0x17_18_1d,
};

/** The y of the case's slot `i` (the biggest board it holds sets the row; every tier's rails sit at the same heights). */
function slotY(i: number): number {
  const slot = geoOf(LAYOUT_CASE).pcie[i];
  if (!slot) {
    throw new Error(`the case has no slot ${i}`);
  }
  return slot.y + 30;
}
/** The bay of the case's slot `i` (`bracketSpan`: the bracket plate's, which the wall's opening is inside of). */
const bay = (i: number) => bracketSpan(slotY(i));
const slotZ = (): commonTypes.Range => [BOARD_Z + 130, BRACKET_TOP - 40];

/** The rear exhaust's round opening in the rear wall, on every case (layout y and depth). */
function rearFanHole(): { d: number; cy: number } {
  return { d: Math.min(REAR_FAN.h, FAN_MAX) * 0.96, cy: REAR_FAN.y + REAR_FAN.h / 2 };
}

const CORNERS = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
] as const;

type Hole = casekit3dTypes.Span | threeTypes.Vector2[];

/** The mount's four screw holes: slots, so the fan can sit a little higher or lower. */
function mountSlots(): Hole[] {
  const fan = rearFanHole();
  return CORNERS.map(([dy, dz]) => {
    const y = fan.cy + dy * fan.d * FAN_SCREW,
      z = REAR_ZC + dz * fan.d * FAN_SCREW;
    return { y0: y - 90, y1: y + 90, z0: z - 26, z1: z + 26, r: 26 };
  });
}

/** A vented column beside the slot row, past the retention bar. */
function ventSlots(f: commonTypes.Frame, slots: number): Hole[] {
  const out: Hole[] = [];
  const vz0 = slotZ()[1] + 260,
    vz1 = Math.min(vz0 + 900, f.z1 - 220);
  if (slots && vz1 - vz0 > 300) {
    for (let i = 0; i < slots; i++) {
      for (let z = vz0; z + 50 <= vz1; z += 110) {
        out.push({ y0: bay(i).y0 + 100, y1: bay(i).y1 - 100, z0: z, z1: z + 50, r: 25 });
      }
    }
  }
  return out;
}

/** The rear wall's openings: the slot row, the I/O plate's, the power supply's, the exhaust's and its mount's, the vented column. */
function rearHoles(f: commonTypes.Frame, slots: number): Hole[] {
  const p = plateSpan(),
    u = basementPlan().psu,
    [z0, z1] = slotZ(),
    fan = rearFanHole();
  // (each opening is its bay (`bracketSpan`) less a 20 rim: from over a NIC's jacks north of the slot's line to under a GPU's outputs south of it)
  const holes: Hole[] = Array.from({ length: slots }, (_, i) => ({
    y0: bay(i).y0 + 20,
    y1: bay(i).y1 - 20,
    z0,
    z1,
    r: 10,
  }));
  holes.push(
    { y0: p.y0 + 20, y1: p.y1 - 20, z0: p.z0 + 20, z1: p.z1 - 20 },
    psuOpening(u),
    wallCircle(fan.cy, REAR_ZC, fan.d / 2),
  );
  if (REAR_FAN_FITTED) {
    holes.push(...mountSlots());
  }
  holes.push(...ventSlots(f, slots));
  return holes;
}

/** The I/O opening's lip, folded in off the wall's inner face. */
function ioLip(body: threeTypes.Material): Mesh {
  const p = plateSpan(),
    x1 = CASE.x + WALL_T;
  return wallX(
    x1,
    x1 + 60,
    { y0: p.y0 + 10, y1: p.y1 - 10, z0: p.z0 + 10, z1: p.z1 - 10, r: 8 },
    [{ y0: p.y0 + 20, y1: p.y1 - 20, z0: p.z0 + 20, z1: p.z1 - 20, r: 4 }],
    body,
    2,
  );
}

/**
 * The retention bar over the far ends of the openings, where the brackets' folds are (away from the board, as a card's top edge is), a
 * thumbscrew per slot through it, in the middle of the slot's bay.
 */
function retentionBar(body: threeTypes.Material, slots: number): threeTypes.Object3D[] {
  const x0 = CASE.x,
    ya = bay(0).y0 - 30,
    yb = bay(slots - 1).y1 + 20,
    za = slotZ()[1] - 24,
    zb = slotZ()[1] + 110;
  const bar = boxW({ x: [x0 - 14, x0], y: [-yb, -ya], z: [za, zb] }, body);
  const spots = Array.from({ length: slots }, (_, i) => ({
    x: x0 - 14,
    y: -(bay(i).y0 + bay(i).y1) / 2,
    z: (za + zb) / 2,
  }));
  return [bar, thumbscrews(spots, 'x-', 56, 64, steel())];
}

/** Over the round opening: a honeycomb grille where the case has a mount (its four screw holes go with it), the Mini's punched grille where it has none. */
function rearGrille(kind: CaseKind): Mesh {
  const fan = rearFanHole();
  const disc = new CircleGeometry(fan.d / 2 + 6, fanSides(fan.d / 23));
  const grille = new Mesh(
    disc,
    REAR_FAN_FITTED
      ? perfMat('hex', fan.d, fan.d, 64, kindTone(kind), { metal: 0.5, rough: 0.45 })
      : perfMat('round', fan.d, fan.d, 50, kindTone(kind), { metal: 0.05, rough: 0.6 }),
  );
  grille.rotation.y = -Math.PI / 2;
  grille.position.set(CASE.x - 2, -fan.cy, REAR_ZC);
  return grille;
}

/**
 * The rear wall (west): a sheet with its openings cut out. The slot row (each opening shows a card's bracket or a vented cover), the I/O plate's
 * opening, the power supply's (its rear stands in it, `psuUnit`), the exhaust's round opening behind a honeycomb grille (the Mini: a punched
 * grille, no fan), the retention bar with a thumbscrew per slot. `boardSlots`: the slots the fitted board has (the case's other openings get a blank cover).
 */
export function rearWall(f: commonTypes.Frame, boardSlots: number): Group {
  const g = new Group(),
    slots = geoOf(LAYOUT_CASE).pcie.length,
    wall = { y0: f.yTop, y1: f.yBot, z0: f.z0, z1: f.z1 };
  g.add(wallX(CASE.x, CASE.x + WALL_T, wall, rearHoles(f, slots), f.body));
  g.add(ioLip(f.body));
  // the slots the board lacks: blank covers behind their openings (the board's own empty slots get theirs in machine3d.ts)
  for (let i = boardSlots; i < slots; i++) {
    g.add(slotBlank(slotY(i), SLOT_BLANK[f.kind]));
  }
  if (slots) {
    g.add(...retentionBar(f.body, slots));
  }
  g.add(rearGrille(f.kind));
  return g;
}

/** The rear fan's four screws, seen in the rear wall's holes: they come and go with the fan. */
export function rearFanScrews(): Group {
  const { cy } = rearFanHole(),
    o = Math.min(REAR_FAN.h, FAN_MAX) * FAN_SCREW;
  const spots = CORNERS.map(([dy, dz]) => ({ x: CASE.x, y: -(cy + dy * o), z: REAR_ZC + dz * o }));
  return screws(spots, 'x-', 58, steel());
}
