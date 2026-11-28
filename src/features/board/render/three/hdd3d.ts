// The 3.5 in. hard disk (see the header of drive3d.ts).
import { BoxGeometry, CylinderGeometry, Group, Mesh } from 'three';
import type * as threeTypes from 'three';
import { SEG, instanced, place } from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { brushed, decalTop, screws, tiled } from './casekit3d';
import type * as casekit3dTypes from './casekit3d';
import { coverAway } from './drivecover3d';
import { hddInside } from './driveinner3d';
import type * as driveinner3dTypes from './driveinner3d';
import { bores, pocketed, receptacle, socketMats, socketW } from './driveports3d';
import type * as driveports3dTypes from './driveports3d';
import { HDD_MM, box, flat, m, xz } from './driveshapes3d';
import type * as driveshapes3dTypes from './driveshapes3d';
import { hddLabel } from './hddlabel3d';
import { decalMat } from './pcbmask3d';

const W = m(HDD_MM.w),
  T = m(HDD_MM.t),
  L = m(HDD_MM.l);
const TOP = T - m(0.8),
  R = m(2.2),
  FOOT = m(1.8);
/** The receptacles' pocket and the height of the casting's lower part round it. */
const POCKET = { x0: m(6), x1: m(52), d: m(6.8) },
  POCKET_TOP = m(8.2);
const SPIN = { x: W / 2, z: L - m(51.5) },
  PIVOT = { x: W - m(20), z: m(19.5) };

const screwMat = (): threeTypes.MeshStandardMaterial => mat(0x2a_2d_32, { metalness: 0.7, roughness: 0.4 });
const hubMat = (metalness: number, roughness: number): threeTypes.MeshStandardMaterial =>
  mat(0xb9_ba_bf, { metalness, roughness });

const spotsAt = (places: readonly (readonly [number, number])[], y: number): casekit3dTypes.Spot[] =>
  places.map(([x, z]) => ({ x, y, z }));

/** The casting: its lower part round the receptacles' pocket, its upper part whole (a frame round the cavity when `open`), its sides down to the rails it stands on. */
function casting(g: Group, cast: threeTypes.MeshStandardMaterial, open: boolean): void {
  const wall = m(4.5);
  const lower = pocketed({ w: W, l: L }, R, POCKET),
    upper = xz({ x0: 0, z0: 0, x1: W, z1: L }, R);
  const holes = open ? [xz({ x0: wall, z0: wall, x1: W - wall, z1: L - wall }, m(2))] : [];
  g.add(
    flat(lower, cast, { y0: FOOT, y1: POCKET_TOP, bevel: m(0.15) }),
    flat(upper, cast, { y0: POCKET_TOP, y1: TOP, bevel: m(0.45), holes }),
  );
  for (const [x0, x1] of [
    [0, m(4.5)],
    [W - m(4.5), W],
  ] as const) {
    g.add(box({ x0, x1, y0: 0, y1: FOOT + 2, z0: R, z1: L - R }, cast));
  }
  g.add(box({ x0: m(4.5), x1: W - m(4.5), y0: 0, y1: FOOT + 2, z0: L - m(3.4), z1: L - R }, cast));
}

/** The label on the cover, its hole round the spindle's screw. */
function label(look: driveshapes3dTypes.DriveLook): Mesh {
  const lab = { x0: m(7.2), x1: W - m(7.2), z0: m(22), z1: L - m(7.5) };
  const mm = m(1);
  const size = { w: (lab.x1 - lab.x0) / mm, h: (lab.z1 - lab.z0) / mm };
  const hole = { u: (SPIN.x - lab.x0) / mm, v: (SPIN.z - lab.z0) / mm, r: 4.4 };
  const print = hddLabel(look, size, hole);
  return decalTop(-(T + 0.8), lab.x0, lab.x1, lab.z0, lab.z1, decalMat(print, { rough: 0.62, cut: true }));
}

/** The cover's screws (the rim's, the spindle's and the actuator's), the spindle's cap and the breather hole. */
function coverFittings(lid: Group): void {
  const screwM = screwMat();
  const rim = spotsAt(
    [
      [m(4), m(4.6)],
      [W - m(4), m(4.6)],
      [m(4), L - m(4.2)],
      [W - m(4), L - m(4.2)],
      [m(4), L * 0.47],
      [W - m(4), L * 0.53],
      [W / 2, L - m(4.2)],
    ],
    T,
  );
  lid.add(
    screws(rim, 'y+', m(1.8), screwM),
    screws([{ x: SPIN.x, y: T + 3, z: SPIN.z }], 'y+', m(2.7), screwM),
    screws([{ x: PIVOT.x, y: T, z: PIVOT.z }], 'y+', m(2.3), screwM),
  );
  const cap = new CylinderGeometry(m(3.3), m(3.3), 3, SEG.drum).translate(SPIN.x, T + 1.5, SPIN.z);
  const capMesh = new Mesh(cap, hubMat(0.9, 0.3));
  lid.add(place(capMesh));
  lid.add(bores([{ x: m(12), y: T, z: m(9) }], 'y+', m(0.8)));
}

/** The cover (a brushed sheet inset in the casting's rim) with its label and fittings. */
function cover(lid: Group, look: driveshapes3dTypes.DriveLook): void {
  const map = tiled(brushed(), 2, 3);
  const sheet = mat(0x4e_53_60, { metalness: 0.8, roughness: 0.4, map });
  const outline = xz({ x0: m(1.4), z0: m(1.6), x1: W - m(1.4), z1: L - m(1.4) }, m(3.2));
  lid.add(flat(outline, sheet, { y0: TOP - 2, y1: T, bevel: m(0.25) }));
  lid.add(label(look));
  coverFittings(lid);
}

/** The threaded holes along each side, 6.35 mm up. */
function sideHoles(g: Group): void {
  const sides = [28.5, 70.1, 130.1].map((f) => L - m(f));
  const at = (x: number) => sides.map((z) => ({ x, y: m(6.35), z }));
  g.add(bores(at(-0.4), 'x-', m(1.75)), bores(at(W + 0.4), 'x+', m(1.75)));
}

/** Its board on the underside, screwed into the casting, the spindle motor's boss beside it. */
function underside(g: Group): void {
  const outline = xz({ x0: m(5.2), z0: m(1), x1: W - m(5.2), z1: m(81) }, m(1.6));
  const board = mat(0x17_3d_29, { roughness: 0.55, metalness: 0.1 });
  g.add(flat(outline, board, { y0: m(0.5), y1: FOOT, bevel: m(0.2) }));
  const heads = spotsAt(
    [
      [m(8), m(6)],
      [W - m(8), m(6)],
      [m(8), m(77)],
      [W - m(8), m(77)],
      [W / 2, m(44)],
    ],
    m(0.5),
  );
  g.add(screws(heads, 'y-', m(1.6), screwMat()));
  const boss = new CylinderGeometry(m(13), m(13.6), m(1.3), SEG.drum).translate(SPIN.x, FOOT - m(0.65), SPIN.z);
  const bossMesh = new Mesh(boss, hubMat(0.85, 0.35));
  g.add(place(bossMesh));
}

/** The receptacles in the pocket: power, then data, then the jumper pins. */
function ports(g: Group, s: driveports3dTypes.SocketMats): Pick<driveshapes3dTypes.DriveModel, 'data' | 'power'> {
  const y0 = m(2.4),
    power = receptacle(g, s, { pins: 15, x0: m(8.2), y0 }),
    dx = m(8.2) + socketW(15) + m(1.9),
    data = receptacle(g, s, { pins: 7, x0: dx, y0 });
  const jx = dx + socketW(7) + m(1.6);
  g.add(box({ x0: jx, x1: jx + m(5.1), y0: y0 + m(0.6), y1: y0 + m(4.4), z0: m(5), z1: m(6.6) }, s.body));
  const pin = (i: number, j: number) => ({ x: jx + m(1.27 + i * 2.54), y: y0 + m(1.3 + j * 2), z: m(3.2) });
  const pins = [0, 1].flatMap((i) => [pin(i, 0), pin(i, 1)]);
  const [side, long] = [m(0.64), m(4)];
  g.add(instanced(new BoxGeometry(side, side, long), s.gold, pins));
  g.add(box({ x0: POCKET.x0, x1: POCKET.x1, y0: FOOT, y1: POCKET_TOP, z0: POCKET.d - 1, z1: POCKET.d }, s.dark));
  return { data, power };
}

/**
 * The 3.5 in. hard disk. `host`: the casting is a frame round an open cavity, and the cover, the label and the screws on it are a lid that fades as the camera
 * comes in, so the platters and the actuator show (`driveinner3d.ts`); without it the casting is solid.
 */
export function hddModel(
  look: driveshapes3dTypes.DriveLook,
  host?: driveinner3dTypes.DriveHost,
): driveshapes3dTypes.DriveModel {
  const g = new Group();
  // (a dark drive, art-style §4: a black casting under a brushed dark stainless cover)
  const cast = mat(0x2a_2d_32, { metalness: 0.65, roughness: 0.55 }),
    s = socketMats();
  const lid = host ? new Group() : g;
  casting(g, cast, host !== undefined);
  cover(lid, look);
  sideHoles(g);
  underside(g);
  const { data, power } = ports(g, s);
  // (a place over the platters, one over the actuator and one over the board's end: the lid goes where the camera is, over a drive far larger than the view)
  if (host) {
    const inside = hddInside(host, { spin: SPIN, pivot: PIVOT, floor: POCKET_TOP });
    coverAway(
      g,
      { lid, inside },
      {
        host,
        at: [
          [SPIN.x, T / 2, SPIN.z],
          [PIVOT.x, T / 2, PIVOT.z + m(30)],
          [W / 2, T / 2, L * 0.3],
        ],
      },
    );
  }
  return { root: g, body: cast, w: W, t: T, l: L, data, power };
}
