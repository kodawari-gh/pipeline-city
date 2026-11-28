// What a SATA drive hides under its cover (docs/PC_PARTS.md "Storage"), built at the drive's real size in the drive's own frame (x across, y up, z from the
// connector end): the SSD's board with its controller, DRAM and four NAND packages, each package a cap over a die that shows its floorplan once the cover is
// gone (`chipdie3d.ts`); the hard disk's stack of platters on the spindle's hub, the top one wearing its tracks and servo wedges, and the actuator over it:
// an arm with its head over the data band, the voice coil at its tail under a steel yoke. The drive fades its cover over `COVER_BAND` (`DriveHost.reveal`).
import { CylinderGeometry, Group, Mesh, Vector2 } from 'three';
import type * as threeTypes from 'three';
import { ramDieArt, ramDiePlan, RAM_DIE } from '@/features/memory/render/ramdie';
import { CTRL_DIE, NAND_DIE, PLATTER, ctrlDieArt, nandDieArt, platterArt } from '@/features/storage/render/diskdie';
import type { Theme } from '@/core/render/theme';
import { FINISH } from '@/core/render/three/artlod';
import { SEG, extrude, place } from '@/core/render/three/geometry';
import type * as geometryTypes from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import type { V3 } from '@/core/render/three/rope';
import { LV_DIE } from './artset3d';
import type * as artset3dTypes from './artset3d';
import { screws, shapeOf } from './casekit3d';
import { dieInPackage } from './chipdie3d';
import type * as chipdie3dTypes from './chipdie3d';
import { box, m } from './driveshapes3d';
import { crystal, inductor, passiveRow, passives, pcbSlab, pkg } from './pcbkit3d';

/** What a drive needs to show its inside: the set that bakes the art, the palette, and how it asks for a zoom at a place (a point in the drive's own frame). */
export interface DriveHost {
  art: artset3dTypes.ArtSet;
  T: Theme;
  reveal: (at: V3, apply: (zoom: number) => void) => void;
}

/** A flat piece with the (x, z) outline `pts` from y0 up to y1. */
function plate(
  pts: Vector2[],
  mt: threeTypes.Material,
  { y0, y1, holes = [] }: { y0: number; y1: number; holes?: Vector2[][] },
): Mesh {
  const g = extrude(shapeOf(pts, holes), {
    depth: y1 - y0,
    bevelEnabled: false,
    curveSegments: SEG.holeCurve,
  });
  g.rotateX(Math.PI / 2).translate(0, y1, 0);
  return place(new Mesh(g, mt));
}

/** An upright cylinder of radius r at (x, z) from y0 up to y1, of `n` sides. */
function disc(
  { x, z, r }: { x: number; z: number; r: number },
  mt: threeTypes.Material,
  { y0, y1, n = SEG.drum }: { y0: number; y1: number; n?: number },
): Mesh {
  const g = new CylinderGeometry(r, r, y1 - y0, n).translate(x, (y0 + y1) / 2, z);
  return place(new Mesh(g, mt));
}

// ------------------------------------------------------------------ the SSD's board
/** The SSD's board in mm: 65 across, 90 long from its connector end; the packages' places in it. */
const SSD_BOARD = { w: 65, l: 90, t: 0.8 } as const;

/** A rectangle on the board, its corner and size in mm. */
const rect = (a: number, b: number, [c, d]: readonly [number, number]): geometryTypes.RectLike => ({
  x: m(a),
  y: m(b),
  w: m(c),
  h: m(d),
});

/** The board being filled: its host, its group, how its packages ask for their zoom and its top face. */
interface SsdParts {
  host: DriveHost;
  g: Group;
  die: chipdie3dTypes.DieHost;
  pt: number;
}

const dramPlan = (): ReturnType<typeof ramDiePlan> => ramDiePlan({ banks: 8, bankGroups: 2 });

/** The controller and its clock, the DRAM cache and the four NAND packages, each over its die. */
function ssdChips({ host, g, die, pt }: SsdParts): void {
  const ctrl = rect(7, 9, [13, 13]),
    xtal = rect(8.6, 4.2, [2, 1.6]),
    dram = rect(25.5, 9, [8, 10.35]);
  const nand = [rect(12, 34, [18, 12]), rect(35, 34, [18, 12]), rect(12, 56, [18, 12]), rect(35, 56, [18, 12])];
  const ctrlBake = host.art.baker(() => ctrlDieArt(host.T, 'ssd-sata')),
    nandBake = host.art.baker(() => nandDieArt(host.T, 1, 'ssd-sata'));
  const dramBake = host.art.baker(() => ramDieArt(host.T, dramPlan()));
  const ctrlArt = { ...CTRL_DIE, bake: ctrlBake };
  dieInPackage(g, die, ctrl, pt, m(1.4), ['KR2258-SA', '2310 TW', 'B12S1.0'], { lid: true }, ctrlArt);
  crystal(g, xtal, pt, m(0.55));
  const dramArt = { ...RAM_DIE, bake: dramBake, turn: true };
  dieInPackage(g, die, dram, pt, m(1), ['KRD3-1G', '2310'], {}, dramArt);
  for (const [i, r] of nand.entries()) {
    const art = { ...NAND_DIE, bake: nandBake };
    dieInPackage(g, die, r, pt, m(1.25), ['KRN3D-128', `T04${i + 1}2 TLC`], {}, art);
  }
}

/** The regulator with its inductors, and the decoupling beside each package. */
function ssdPower({ g, pt }: SsdParts): void {
  pkg(g, rect(44, 9.5, [3, 3]), pt, m(0.75), ['P9M']);
  for (const y of [9, 12, 15]) {
    inductor(g, rect(50, y, [1.6, 2]), pt, m(1), 'R47');
  }
  const rows: readonly (readonly [number, number, number, number])[] = [
    [6, 24, 7, 2.2],
    [24, 23.6, 4, 2.2],
    [11, 48.6, 7, 2.4],
    [34, 48.6, 7, 2.4],
    [11, 70.6, 7, 2.4],
    [34, 70.6, 7, 2.4],
  ];
  const parts = rows.flatMap(([x, y, n, pitch]) => passiveRow(m(x), m(y), n, m(pitch), '0402'));
  passives(g, parts, pt);
}

/** The black board itself. */
function ssdSlab(pt: number): ReturnType<typeof pcbSlab> {
  const { w, l } = SSD_BOARD;
  const outline: Parameters<typeof pcbSlab>[0] = [
    [0, 0],
    [m(w), 0],
    [m(w), m(l)],
    [0, m(l)],
  ];
  return pcbSlab(outline, 0, pt, 0x12_15_19);
}

/**
 * The 2.5 in. SSD's board, its bottom at drive height `at.y`, its connector end at drive depth `at.z` and its west edge at drive `at.x`: a black board with the controller (a lidded
 * package and its clock), the DRAM cache and four NAND packages in two rows, the regulator and its decoupling. Each package is a cap over its die (`dieInPackage`); each asks for its zoom at its own place.
 */
export function ssdBoard(host: DriveHost, at: { x: number; y: number; z: number }): Group {
  const { x, y, z } = at,
    root = new Group(),
    g = new Group(),
    pt = m(SSD_BOARD.t);
  // (the board's frame is a PCB's: x east, y south, depth up: turned so its y runs along the drive and its depth up)
  root.rotation.x = -Math.PI / 2;
  root.position.set(x, y, z);
  root.add(g);
  g.add(ssdSlab(pt));
  const die: chipdie3dTypes.DieHost = {
    art: host.art,
    T: host.T,
    reveal: (r, d, apply) => {
      host.reveal([x + r.x + r.w / 2, y + d, z + r.y + r.h / 2], apply);
    },
  };
  const parts: SsdParts = { host, g, die, pt };
  ssdChips(parts);
  ssdPower(parts);
  return root;
}

// ------------------------------------------------------------------ the hard disk's inside
/** The hard disk's inside, in units of the drive's frame: where its parts stand and how tall the cavity is. */
export interface HddFit {
  spin: { x: number; z: number };
  pivot: { x: number; z: number };
  floor: number;
}

/** The platters' radius (95 mm across on a 3.5 in. drive: 45 mm leaves the casting's wall clear), the heads' reach along the arm (mm from the pivot). */
const PLATTER_R_MM = 45,
  ARM_MM = 58;

/** The hard disk's metals: the platters' glass, the hubs' steel, the dark of the clamp and the head. */
interface HddMats {
  glass: threeTypes.Material;
  steel: threeTypes.Material;
  dark: threeTypes.Material;
}

/** The platters, 0.8 mm each at a 4 mm pitch, the hub through them. Returns the top one's height. */
function platters(g: Group, f: HddFit, mats: HddMats): number {
  const { x, z } = f.spin,
    r = m(PLATTER_R_MM);
  const tops = [3.4, 7.4, 11.4].map((v) => f.floor + m(v)),
    top = f.floor + m(11.4);
  for (const [i, y] of tops.entries()) {
    const n = i === 2 ? SEG.drum * 3 : SEG.drum * 2;
    g.add(disc({ x, z, r }, mats.glass, { y0: y - m(0.8), y1: y, n }));
  }
  g.add(disc({ x, z, r: m(9) }, mats.steel, { y0: f.floor, y1: top }));
  return top;
}

/** The top platter's face: the 2D platter's art on the disc, hidden with the cover (it bakes nothing before). */
function platterFace(host: DriveHost, f: HddFit, top: number): Group {
  const frame = new Group(),
    inner = new Group(),
    k = m(PLATTER_R_MM) / PLATTER.R;
  frame.position.set(f.spin.x, top + 0.3, f.spin.z);
  frame.rotation.x = -Math.PI / 2;
  frame.scale.setScalar(k);
  inner.position.set(-PLATTER.w / 2, PLATTER.h / 2, 0);
  frame.add(inner);
  const { bake } = host.art.baker(() => platterArt(host.T));
  host.art.surface(inner, bake, { x: 0, y: 0, w: PLATTER.w, h: PLATTER.h }, 0, LV_DIE, FINISH.die);
  return frame;
}

/** The clamp ring over the hub, its six screws, the cap. */
function clamp(g: Group, f: HddFit, { top, mats }: { top: number; mats: HddMats }): void {
  const { x, z } = f.spin;
  g.add(
    disc({ x, z, r: m(13.4) }, mats.dark, { y0: top, y1: top + m(1) }),
    disc({ x, z, r: m(4.6) }, mats.steel, { y0: top + m(1), y1: top + m(2.4) }),
  );
  const heads = Array.from({ length: 6 }, (_, i) => {
    const a = (i / 6) * Math.PI * 2;
    return { x: x + Math.cos(a) * m(10.2), y: top + m(1), z: z + Math.sin(a) * m(10.2) };
  });
  g.add(screws(heads, 'y+', m(1.2), mats.dark));
}

/** The twelve-sided lightening hole of radius r, s along the arm (both mm). */
const lightening = ([s, r]: readonly [number, number]): Vector2[] =>
  Array.from({ length: 12 }, (_, i) => {
    const a = (i / 12) * Math.PI * 2;
    return new Vector2(Math.cos(a) * m(r), m(s) + Math.sin(a) * m(r));
  });

/** The arm over the top platter, y0..y1 up, with the head: a slider under the arm's tip, over the band. */
function arm(act: Group, mats: HddMats, { y0, y1 }: { y0: number; y1: number }): void {
  const L = m(ARM_MM);
  const outline = [
    new Vector2(m(-3.4), m(2)),
    new Vector2(m(3.4), m(2)),
    new Vector2(m(1.1), L),
    new Vector2(m(-1.1), L),
  ];
  const holes: readonly (readonly [number, number])[] = [
    [14, 1.5],
    [26, 1.2],
    [38, 0.9],
  ];
  const lighten = holes.map((h) => lightening(h));
  act.add(plate(outline, mats.steel, { y0, y1, holes: lighten }));
  const head = {
    x0: m(-0.8),
    x1: m(0.8),
    y0: y0 - m(0.55),
    y1: y0,
    z0: L - m(0.5),
    z1: L + m(2.9),
  };
  act.add(box(head, mats.dark));
}

/** The pivot's bearing, the voice coil behind it, the steel yoke over the coil on two posts. */
function voiceCoil(act: Group, mats: HddMats, { floor, y0, y1 }: { floor: number; y0: number; y1: number }): void {
  const bearing = { x: 0, z: 0, r: m(4.6) };
  act.add(disc(bearing, mats.steel, { y0: floor + m(1), y1: y1 + m(2.5) }));
  const outline = [
    new Vector2(m(-4.6), m(-1)),
    new Vector2(m(4.6), m(-1)),
    new Vector2(m(5.2), m(-12.5)),
    new Vector2(m(-5.2), m(-12.5)),
  ];
  const copper = mat(0xc0_79_3a, { metalness: 0.7, roughness: 0.4 });
  act.add(plate(outline, copper, { y0, y1 }));
  const yoke = { x0: m(-6), x1: m(6), y0: y1 + m(0.8), y1: y1 + m(2.2), z0: m(-13), z1: m(-1) };
  act.add(box(yoke, mats.steel));
  for (const px of [-5, 5]) {
    const post = { x: m(px), z: m(-12), r: m(0.9) };
    act.add(disc(post, mats.steel, { y0: floor, y1: y1 + m(0.8), n: SEG.post }));
  }
}

/** The actuator: built along +z from its pivot, then turned to point at the spindle. */
function actuator(f: HddFit, { top, mats }: { top: number; mats: HddMats }): Group {
  const dx = f.spin.x - f.pivot.x,
    dz = f.spin.z - f.pivot.z,
    act = new Group(),
    y0 = top + m(1.1),
    y1 = y0 + m(0.8);
  act.position.set(f.pivot.x, 0, f.pivot.z);
  act.rotation.y = Math.atan2(dx, dz);
  arm(act, mats, { y0, y1 });
  voiceCoil(act, mats, { floor: f.floor, y0, y1 });
  return act;
}

/**
 * The hard disk's inside: three platters on the spindle's hub (the top one wears the baked art: tracks, servo wedges, the clamp ring), the clamp and its screws, the actuator: the arm
 * over the top platter with its head on the data band, the pivot's bearing, the voice coil at its tail and the steel yoke over it. `f.floor`: the casting's floor.
 */
export function hddInside(host: DriveHost, f: HddFit): Group {
  const g = new Group();
  const mats: HddMats = {
    glass: mat(0x2a_2d_32, { metalness: 0.85, roughness: 0.28 }),
    steel: mat(0xb9_ba_bf, { metalness: 0.9, roughness: 0.32 }),
    dark: mat(0x2a_2d_32, { metalness: 0.7, roughness: 0.4 }),
  };
  const top = platters(g, f, mats);
  g.add(platterFace(host, f, top));
  clamp(g, f, { top, mats });
  g.add(actuator(f, { top, mats }));
  return g;
}
