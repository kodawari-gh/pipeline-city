/* oxlint-disable import/max-dependencies -- one model: the cages, their drives, their materials */
// The drive cages in 3D (docs/PC_PARTS.md "Storage"), as real ones: a steel cage in the main compartment along the case's front, east of the
// cable gutter, on the shroud, the front fans blowing through its open sides at the drives; and a cage of two under it in the basement, out of
// that air, as a Define 7's or a 4000D's. They hold a tray for each bay (`BAY_CELLS`: slots sata0 and sata1 in the basement, the rest in the
// main cage, each cage top down, 34 mm apart, as real cages), each a steel sled lying flat that slides out to the glass side: its floor with air windows and
// the 2.5 in. drive's four screw holes, a rail either side with two tool-less pins (in rubber rings) that go into the 3.5 in. drive's side holes,
// a pull handle with a finger hole and a latch at its front. A drive lies on its tray with its SATA receptacles at the back, toward the case's tray
// sheet (machine3d.ts plugs its cables there and runs them back through the sheet's opening, casetray3d.ts). A cage's back flanges are screwed
// to the tray sheet. An empty bay keeps its empty tray; a fitted drive's tray goes with the drive (it slides out with it, buildmotion.ts).
// The 2D keeps its column of cells (`BAY_CELLS`) at the cage's west end. The tray itself is in drivetray3d.ts.
import { Group } from 'three';
import type * as threeTypes from 'three';
import { rectBox } from '@/core/render/three/geometry';
import type * as geometryTypes from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { unseen } from '@/core/render/three/pick';
import { CASE_FRONT as FRONT } from '@/features/room/render/three/roomplan';
import type { CaseKind } from '@/features/room/render/shell/casedecor';
import { BASE_BAYS, BAY_CELLS, CAGE_W, CELL_H, PSU } from '../layout/layout';
import { perforatedFlatRun, plateY, screws, wallX } from './casekit3d';
import type * as casekit3dTypes from './casekit3d';
import { HDD_MM } from './driveshapes3d';
import { HDD_LIFT, TRAY, sheet, trayModel } from './drivetray3d';
import { MM } from './pcbkit3d';
import { TRAY_Z } from './wires3d';

export { TRAY, onTray } from './drivetray3d';

type RectLike = geometryTypes.RectLike;
/** The cage's steel. */
const SHEET = 18;

/** Each kind's cage (its case's paint, bare zinc in the Mini). */
const CAGE_TONE: Record<CaseKind, number> = {
  oem: 0x4e_53_60,
  matte: 0x1b_1c_20,
  gamer: 0x23_28_38,
  show: 0x17_18_1b,
};

/** A tray's place: its west edge, its floor's bottom (world y), its back (z); slot sata<slot>. */
export interface TraySpot {
  slot: number;
  x: number;
  y: number;
  z: number;
}

export interface CagePlan {
  /** The cage's box: layout x and y (y down), depth z. */
  x0: number;
  x1: number;
  top: number;
  bottom: number;
  z0: number;
  z1: number;
  trays: TraySpot[];
}

/** A cage over some of the bay cells (`from` to `to`, the slots), from the tray sheet to `z1`, each tray's floor on its cell's bottom line, its bottom on `floor` or lower. */
function planOf(
  cells: readonly RectLike[],
  [from, to]: readonly [number, number],
  { floor, z1 }: { floor: number; z1: number },
): CagePlan {
  const mine = cells.slice(from, to),
    x0 = mine[0]?.x ?? 0,
    x1 = x0 + CAGE_W;
  const top = Math.min(...mine.map((c) => c.y)) - 70,
    bottom = Math.max(floor, ...mine.map((c) => c.y + c.h + 60));
  const tx = x0 + (CAGE_W - TRAY.w) / 2,
    tz = z1 - 15 - TRAY.l;
  const trays = mine.map((c, i) => ({ slot: from + i, x: tx, y: -(c.y + c.h), z: tz }));
  return { x0, x1, top, bottom, z0: TRAY_Z, z1, trays };
}

/** The main cage and its trays: over the main bays, from the tray sheet to the glass. It stands on the shroud's shelf (`basement3d.ts`), as a
 *  Define 7's cage on its shroud: its bottom on the shroud's top. */
export const cagePlan = (cells: readonly RectLike[] = BAY_CELLS): CagePlan =>
  planOf(cells, [BASE_BAYS, cells.length], { floor: PSU.y, z1: FRONT - 95 });

/** The basement's cage under the main one: its two bays, on the basement's floor (its bottom cell's line), behind the shroud's folded edge at the glass side. */
export const baseCagePlan = (cells: readonly RectLike[] = BAY_CELLS): CagePlan =>
  planOf(cells, [0, BASE_BAYS], { floor: -Infinity, z1: FRONT - 120 });

/** The tray of a bay, in whichever cage holds it. */
export const traySpot = (plans: readonly CagePlan[], slot: number): TraySpot | undefined =>
  plans.flatMap((p) => p.trays).find((t) => t.slot === slot);

/** A bay seen through the glass (layout coordinates): its tray's width, from the floor to a hard disk's top. The lenses mark the drive in it with this. */
export function bayRect(slot: number, plans: readonly CagePlan[] = [baseCagePlan(), cagePlan()]): RectLike | null {
  const t = traySpot(plans, slot);
  if (!t) {
    return null;
  }
  const top = -t.y - HDD_LIFT - HDD_MM.t * MM;
  return { x: t.x, y: top, w: TRAY.w, h: -t.y - top };
}

/** A tray placed at its spot in the cage. */
export function trayAt(kind: CaseKind, spot: TraySpot, fitted: 'hdd' | 'ssd' | null = null): Group {
  const t = trayModel(kind, fitted);
  t.position.set(spot.x, spot.y, spot.z);
  return t;
}

/** The side walls (open to the fans' air, one window a tray) and the guides under each tray's rails. */
function cageSides(g: Group, p: CagePlan, steel: threeTypes.Material): void {
  const wins: casekit3dTypes.Span[] = p.trays.map((t) => ({
    y0: -t.y - CELL_H + 90,
    y1: -t.y - 100,
    z0: p.z0 + 300,
    z1: p.z1 - 240,
    r: 60,
  }));
  for (const x of [p.x0, p.x1 - SHEET]) {
    g.add(wallX(x, x + SHEET, { y0: p.top, y1: p.bottom, z0: p.z0, z1: p.z1 }, wins, steel, 2));
  }
  for (const t of p.trays) {
    for (const x of [p.x0 + SHEET, p.x1 - SHEET - 46]) {
      g.add(rectBox({ x, y: -t.y, w: 46, h: 16 }, p.z0 + 140, p.z1 - 30, steel));
    }
  }
}

/** The top and the bottom, slotted. One hole method: the plates stay whole; their slotted areas are perforated sheets on a dark backing (casekit3d `perforatedFlat`). */
function cagePlates(g: Group, p: CagePlan, { kind, steel }: { kind: CaseKind; steel: threeTypes.Material }): void {
  g.add(
    plateY(p.x0, p.x1, p.z0, p.z1, p.top, SHEET, [], steel, 3),
    plateY(p.x0, p.x1, p.z0, p.z1, p.bottom - SHEET, SHEET, [], steel, 3),
  );
  const sx0 = p.x0 + 220,
    sx1 = p.x1 - 180,
    sz0 = p.z0 + 300,
    sz1 = p.z1 - 200,
    so = sheet(kind),
    perf = { metal: so.metalness, rough: so.roughness };
  const rows: Parameters<typeof perforatedFlatRun>[1] = [
    [sx0, sx1, sz0, sz1],
    [sx0, sx1, sz0, sz1, -(p.bottom - SHEET)],
  ];
  g.add(perforatedFlatRun(-p.top, rows, 'slot', 110, CAGE_TONE[kind], perf));
}

/** The folds down the front edges, the flanges at the back and their screws into the tray sheet. */
function cageFixings(
  g: Group,
  p: CagePlan,
  { steel, bolt }: { steel: threeTypes.Material; bolt: threeTypes.Material },
): void {
  for (const x of [p.x0, p.x1 - 30]) {
    g.add(rectBox({ x, y: p.top, w: 30, h: p.bottom - p.top }, p.z1 - SHEET, p.z1, steel));
  }
  const flange = (y: number) => rectBox({ x: p.x0 - 60, y, w: p.x1 - p.x0 + 120, h: 130 }, p.z0, p.z0 + SHEET, steel);
  g.add(flange(p.top), flange(p.bottom - 130));
  const heads: casekit3dTypes.Spot[] = [p.top + 65, p.bottom - 65].flatMap((y) =>
    [p.x0 + 120, (p.x0 + p.x1) / 2, p.x1 - 120].map((x) => ({ x, y: -y, z: p.z0 + SHEET })),
  );
  g.add(screws(heads, 'z+', 2.8 * MM, bolt));
}

/** An empty tray in each bay not in `filled`. Its meshes go straight into the cage, in its frame: the still ones of all the trays then merge with the cage's (`mergeSiblings`). */
function emptyTrays(g: Group, p: CagePlan, { kind, filled }: { kind: CaseKind; filled: ReadonlySet<string> }): void {
  for (const t of p.trays) {
    if (filled.has(`sata${t.slot}`)) {
      continue;
    }
    const tray = trayAt(kind, t);
    tray.updateMatrix();
    // (a copy: `add` takes each child off the tray)
    const children = [...tray.children];
    for (const c of children) {
      c.applyMatrix4(tray.matrix);
      g.add(c);
    }
  }
}

/**
 * The cage, in its case's finish: its side walls (open to the fans' air, one window a tray), the guides the trays' rails ride on, the top and
 * the bottom with their slots, the folds at the front, the flanges screwed to the tray sheet at the back; and an empty tray in each bay not in `filled`.
 */
export function driveCage(p: CagePlan, kind: CaseKind = 'gamer', filled: ReadonlySet<string> = new Set()): Group {
  const g = new Group(),
    steel = mat(CAGE_TONE[kind], sheet(kind)),
    bolt = mat(kind === 'oem' ? 0x95_9a_a3 : 0x62_66_6e, { metalness: 0.8, roughness: 0.35 });
  cageSides(g, p, steel);
  cagePlates(g, p, { kind, steel });
  cageFixings(g, p, { steel, bolt });
  emptyTrays(g, p, { kind, filled });
  return g;
}

/** The cage's box, for the cables to keep clear of. */
export const cageBox = (p: CagePlan): { min: [number, number, number]; max: [number, number, number] } => ({
  min: [p.x0, -p.bottom, p.z0],
  max: [p.x1, -p.top, p.z1],
});

/** The unseen box an empty bay is picked by: its tray and the room over it. */
export function trayHit(t: TraySpot): threeTypes.Mesh {
  const r = { x: t.x, y: -(t.y + CELL_H - 40), w: TRAY.w, h: CELL_H - 40 };
  const clear = mat(0, { transparent: true, opacity: 0, depthWrite: false });
  return unseen(rectBox(r, t.z, t.z + TRAY.l + 30, clear));
}

/** The rubber-lined slot in the tray sheet behind the cage the drives' cables go back through: by their plugs, clear of the sheet's beads and lacing slots. */
export const cageGrommet = (p: CagePlan): RectLike => ({
  x: p.x0 + 900,
  y: p.top + 220,
  w: 240,
  h: Math.max(240, p.bottom - p.top - 440),
});
