// A drive cage's tray (see the header of drivecage3d.ts): a steel sled lying flat, its rails' pins, its handle and latch.
import { CylinderGeometry, Group, Vector2 } from 'three';
import type * as threeTypes from 'three';
import { SEG, instanced } from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import type * as casedecorTypes from '@/features/room/render/shell/casedecor';
import { perforatedFlatRun, screws, shapeOf, slab, wallX } from './casekit3d';
import type * as casekit3dTypes from './casekit3d';
import { HDD_MM, SSD_MM, box, flat, xy, xz } from './driveshapes3d';
import { MM } from './pcbkit3d';

/** A tray, in units: across, long, its floor's sheet, a rail's thickness and height, the handle's height. */
export const TRAY = { w: 2430, l: 3447, floor: 18, rail: 41, railH: 300, handleH: 330 } as const;
/** How far a drive's connector end sits in from the tray's back. */
const DRIVE_Z = 20;
/** The hard disk rides on the rails' pins 1.8 mm over the floor; the SSD lies on the floor, screwed from under it. */
export const HDD_LIFT = 60;
/** The pins' height over the floor's bottom: the hard disk's side holes are 6.35 mm up. */
const PIN_Y = HDD_LIFT + 6.35 * MM;
/** The pins' places along the tray: the hard disk's back and front side holes (130.1 and 28.5 mm from its front). */
const PIN_BACK = DRIVE_Z + (HDD_MM.l - 130.1) * MM,
  PIN_FRONT = DRIVE_Z + (HDD_MM.l - 28.5) * MM;

/** Each kind's trays (a shade lighter than its cage). */
const TRAY_TONE: Record<casedecorTypes.CaseKind, number> = {
  oem: 0xc3_c5_bd,
  matte: 0x2f_31_36,
  gamer: 0x3a_40_50,
  show: 0x22_23_28,
};
/** The sheet's finish: bare zinc in the Mini, paint in the Micro and Mid, black powder coat in the Full (matt, so it does not take the room's warm light as tan). */
const PAINT = { metalness: 0.3, roughness: 0.45 };
const SHEET_FINISH: Record<casedecorTypes.CaseKind, { metalness: number; roughness: number }> = {
  oem: { metalness: 0.6, roughness: 0.45 },
  matte: PAINT,
  gamer: PAINT,
  show: { metalness: 0.1, roughness: 0.7 },
};
export const sheet = (kind: casedecorTypes.CaseKind): { metalness: number; roughness: number } => SHEET_FINISH[kind];

/** Where a drive lies in its tray (the tray's frame): centred across it, its connector end at the back, on the pins or on the floor. */
export const onTray = (hdd: boolean): { x: number; y: number; z: number } => ({
  x: (TRAY.w - (hdd ? HDD_MM.w : SSD_MM.w) * MM) / 2,
  y: hdd ? HDD_LIFT : TRAY.floor,
  z: DRIVE_Z,
});

/** A circle in a sheet's (x, z) plane. */
const hole = ({ x, z }: { x: number; z: number }, r: number): Vector2[] =>
  Array.from({ length: 16 }, (_, k) => {
    const a = (k / 16) * Math.PI * 2;
    return new Vector2(x + Math.cos(a) * r, z + Math.sin(a) * r);
  });

/** Where the SSD's four screws go through the floor: under its bottom holes (4.07 mm in from its sides, 14 and 90.6 mm from its front). */
function ssdScrews(): { x: number; z: number }[] {
  const o = onTray(false),
    w = SSD_MM.w * MM;
  return [SSD_MM.l - 14, SSD_MM.l - 90.6].flatMap((z) =>
    [4.07 * MM, w - 4.07 * MM].map((x) => ({ x: o.x + x, z: o.z + z * MM })),
  );
}

/** The floor: the SSD's screw holes stay (real fixings); the two air windows and the row of slots by each rail are perforated sheets. */
function trayFloor(g: Group, kind: casedecorTypes.CaseKind, steel: threeTypes.Material): void {
  const { w: W, l: L, floor: F } = TRAY;
  const holes = ssdScrews().map((s) => hole(s, 1.8 * MM));
  const outline = xz({ x0: 0, z0: 0, x1: W, z1: L - 26 }, 26);
  g.add(flat(outline, steel, { y0: 0, y1: F, bevel: 3, holes }));
  const so = sheet(kind),
    fp = { metal: so.metalness, rough: so.roughness };
  const rows: [number, number, number, number][] = [
    [700, W - 700, 420, 1780],
    [700, W - 700, 2240, 3180],
  ];
  for (let z = 520; z + 260 < L - 300; z += 420) {
    rows.push([150, 330, z, z + 260], [W - 330, W - 150, z, z + 260]);
  }
  // (its two meshes, not their group: they merge with the other trays')
  g.add(...perforatedFlatRun(F, rows, 'slot', 110, TRAY_TONE[kind], fp).children);
}

/** The rails, folded up from the floor, a long window in each between its pins. */
function trayRails(g: Group, steel: threeTypes.Material): void {
  const { w: W, l: L, floor: F, rail: R, railH: H } = TRAY;
  const win: casekit3dTypes.Span = {
    y0: -(H - 70),
    y1: -(F + 80),
    z0: PIN_BACK + 260,
    z1: PIN_FRONT - 260,
    r: 40,
  };
  for (const x of [0, W - R]) {
    g.add(wallX(x, x + R, { y0: -H, y1: 0, z0: 40, z1: L - 26 }, [win], steel, 3));
  }
}

/** A pin or its ring: a short cylinder lying across the tray, from the rail's face toward `dir`. */
const stud = (dir: 1 | -1, { r, len, n }: { r: number; len: number; n: number }): CylinderGeometry =>
  new CylinderGeometry(r, r, len, n).rotateZ(Math.PI / 2).translate((dir * len) / 2, 0, 0);

/** The pins, through a rubber ring on each rail's inner face, pointing at the drive's side holes. */
function trayPins(g: Group): void {
  const rubber = mat(0x13_15_18, { roughness: 0.9 }),
    pinM = mat(0xb9_ba_bf, { metalness: 0.88, roughness: 0.3 });
  const sides: readonly (readonly [number, 1 | -1])[] = [
    [TRAY.rail, 1],
    [TRAY.w - TRAY.rail, -1],
  ];
  for (const [x, dir] of sides) {
    const at = [PIN_BACK, PIN_FRONT].map((z) => ({ x, y: PIN_Y, z }));
    const ring = stud(dir, { r: 4 * MM, len: 1.2 * MM, n: SEG.disc }),
      pin = stud(dir, { r: 1.5 * MM, len: 4 * MM, n: SEG.post });
    const proud = at.map(({ y, z }) => ({ x: x + dir * 1.2 * MM, y, z }));
    g.add(instanced(ring, rubber, at), instanced(pin, pinM, proud));
  }
}

/** The handle across the front: a plate with a finger hole, the latch's grip at its east end with its ribs. */
function trayHandle(g: Group, steel: threeTypes.Material): void {
  const { w: W, l: L, handleH: HH } = TRAY;
  const latch = mat(0x13_15_18, { roughness: 0.55 });
  const outline = xy({ x0: 0, y0: 0, x1: W, y1: HH }, 30),
    finger = xy({ x0: W / 2 - 420, y0: 120, x1: W / 2 + 420, y1: 245 }, 62),
    face = shapeOf(outline, [finger]);
  g.add(slab(face, L - 26, L, steel, 4));
  g.add(box({ x0: W - 430, x1: W - 90, y0: 60, y1: 270, z0: L, z1: L + 22 }, latch));
  const ribs = [0, 1, 2, 3].map((i) => ({ x: W - 380 + i * 80, y: 165, z: L + 26 }));
  const rib = new CylinderGeometry(9, 9, 160, SEG.rod);
  g.add(instanced(rib, latch, ribs));
}

/** The SSD's four screws under the floor. */
function trayScrews(): threeTypes.Mesh | Group {
  const heads = ssdScrews().map((s): casekit3dTypes.Spot => ({ x: s.x, y: 0, z: s.z }));
  return screws(heads, 'y-', 2.4 * MM, mat(0x2a_2d_32, { metalness: 0.7, roughness: 0.4 }));
}

/**
 * A tray in its own frame (x across, y up from its floor's bottom, z from its back to its handle), in its case's finish. `fitted` adds the
 * fixings its drive takes: the SSD's four screws under the floor.
 */
export function trayModel(kind: casedecorTypes.CaseKind, fitted: 'hdd' | 'ssd' | null = null): Group {
  const g = new Group(),
    steel = mat(TRAY_TONE[kind], sheet(kind));
  trayFloor(g, kind, steel);
  trayRails(g, steel);
  trayPins(g);
  trayHandle(g, steel);
  if (fitted === 'ssd') {
    g.add(trayScrews());
  }
  return g;
}
