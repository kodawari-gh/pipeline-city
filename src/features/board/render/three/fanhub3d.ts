// The fan hub in 3D: the small fan and lighting controller in the basement, west of its drive cage, as the 2D draws it (`fanHub`, room/render/desk/props/caseFanHub.ts).
// A green board on four brass standoffs with its printed labels (fanhubsilk3d.ts) and traces, the controller and its passives, a side-entry fan header
// per mount along the top edge (the fan cords' plugs seat in these, `buildCables`: their seats do not move), the input header, the SATA power socket on
// the west edge, three addressable-light outputs and the USB header along the bottom edge.
import { BoxGeometry, CylinderGeometry, Group } from 'three';
import { SEG, drum, instanced, rectBox, softBox } from '@/core/render/three/geometry';
import type * as geometryTypes from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { CASE_Z } from '@/features/room/render/three/roomplan';
import { hubHeaders } from '@/features/room/render/desk/props/case';
import { FAN_HUB, HUB_POWER_Y } from '../layout/layout';
import { decal, grow, outlinePts, screws, shapeOf, slab } from './casekit3d';
import type * as casekit3dTypes from './casekit3d';
import { hubCorners, silk } from './fanhubsilk3d';
import { TRAY_Z } from './wires3d';

/** The depth of the hub's board: under the plugs' middle line (CASE_Z + 240), which the side-entry headers stand on. */
const PCB_Z0 = CASE_Z + 176,
  PCB_Z1 = CASE_Z + 196;

const box = new BoxGeometry(1, 1, 1);
interface Bit {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
}
/** A box as an instance: a layout rect and a depth range. */
const bit = (r: geometryTypes.RectLike, z0: number, z1: number): Bit => ({
  x: r.x + r.w / 2,
  y: -(r.y + r.h / 2),
  z: (z0 + z1) / 2,
  sx: r.w,
  sy: r.h,
  sz: z1 - z0,
});

/** The headers' parts, gathered into one mesh each. */
interface Headers {
  shell: Bit[];
  floors: Bit[];
  pins: Bit[];
}

/** The board on its four standoffs and screws, its print over it. */
function board(g: Group, headers: readonly { x: number }[]): void {
  const h = FAN_HUB,
    z = PCB_Z1;
  const outline = shapeOf(outlinePts(h, 26)),
    green = mat(0x1d_1e_22, { roughness: 0.55, metalness: 0.1 });
  g.add(slab(outline, PCB_Z0, PCB_Z1, green, 3));
  const face = grow(h, -8),
    print = mat(0xff_ff_ff, { map: silk(h, headers), roughness: 0.55, metalness: 0.1 });
  g.add(decal(face, z + 0.5, print));
  const corners: casekit3dTypes.Spot[] = hubCorners(h).map(([x, y]) => ({ x, y: -y, z: z + 1 }));
  g.add(screws(corners, 'z+', 34, mat(0xb9_ba_bf, { metalness: 0.85, roughness: 0.3 })));
  const post = new CylinderGeometry(30, 30, PCB_Z0 - TRAY_Z, SEG.joint).rotateX(Math.PI / 2),
    brass = mat(0xd4_af_5f, { metalness: 0.65, roughness: 0.5 }),
    posts = corners.map(({ x, y }) => ({ x, y, z: (PCB_Z0 + TRAY_Z) / 2 }));
  g.add(instanced(post, brass, posts));
}

/** A side-entry fan header at `hx` along the top edge: walls either side of the plug's mouth, four gold pins pointing north. */
function sideEntry({ shell, floors, pins }: Headers, hx: number): void {
  const h = FAN_HUB,
    z = PCB_Z1,
    a = hx - 44,
    b = hx + 44,
    top = z + 88;
  shell.push(
    bit({ x: a, y: h.y + 24, w: 88, h: 72 }, z, top),
    bit({ x: a, y: h.y - 44, w: 9, h: 68 }, z, top),
    bit({ x: b - 9, y: h.y - 44, w: 9, h: 68 }, z, top),
  );
  floors.push(bit({ x: a + 9, y: h.y - 44, w: 70, h: 68 }, z, z + 6));
  for (let k = 0; k < 4; k++) {
    pins.push(bit({ x: hx - 26 + k * 16, y: h.y - 36, w: 6, h: 62 }, z + 41, z + 47));
  }
}

/** A top-entry header along the bottom edge: a shell with a dark floor and upright pins. */
function topEntry(
  { shell, floors, pins }: Headers,
  r: geometryTypes.RectLike,
  { cols, rows }: { cols: number; rows: number },
): void {
  const z = PCB_Z1,
    t = 8,
    top = z + 62;
  shell.push(
    bit({ x: r.x, y: r.y, w: r.w, h: t }, z, top),
    bit({ x: r.x, y: r.y + r.h - t, w: r.w, h: t }, z, top),
    bit({ x: r.x, y: r.y + t, w: t, h: r.h - 2 * t }, z, top),
    bit({ x: r.x + r.w - t, y: r.y + t, w: t, h: r.h - 2 * t }, z, top),
  );
  floors.push(bit(r, z, z + 8));
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      const pin = { x: r.x + (r.w * (i + 0.5)) / cols - 5, y: r.y + (r.h * (j + 0.5)) / rows - 5, w: 10, h: 10 };
      pins.push(bit(pin, z + 8, z + 50));
    }
  }
}

/** A side-entry fan header per mount and the input header, then the light outputs and the USB header along the bottom edge. */
function headerRows(parts: Headers, headers: readonly { x: number }[]): void {
  const h = FAN_HUB;
  for (const p of headers) {
    sideEntry(parts, p.x);
  }
  sideEntry(parts, h.x + 90);
  for (let k = 0; k < 3; k++) {
    topEntry(parts, { x: h.x + 200 + k * 180, y: h.y + h.h - 130, w: 150, h: 56 }, { cols: 3, rows: 1 });
  }
  topEntry(parts, { x: h.x + h.w - 380, y: h.y + h.h - 150, w: 280, h: 84 }, { cols: 5, rows: 2 });
}

/** The SATA power socket on the west edge, its mouth to the west. */
function powerSocket(g: Group, pins: Bit[]): void {
  const h = FAN_HUB,
    z = PCB_Z1,
    py = HUB_POWER_Y,
    sock: geometryTypes.RectLike = { x: h.x - 30, y: py - 170, w: 130, h: 340 };
  g.add(softBox(sock, z, z + 80, mat(0x1d_1e_22, { roughness: 0.5 }), 8));
  const mouth = mat(0x05_06_08, { roughness: 0.85 });
  g.add(rectBox({ x: h.x - 33, y: py - 150, w: 8, h: 300 }, z + 22, z + 58, mouth));
  for (let k = 0; k < 15; k++) {
    pins.push(bit({ x: h.x - 35, y: py - 140 + k * 19.4, w: 4, h: 8 }, z + 34, z + 46));
  }
}

/** The controller's chip with its legs round it, the passives each side and the crystal. */
function controller(g: Group, { mx, my }: { mx: number; my: number }): void {
  const z = PCB_Z1;
  const plastic = mat(0x05_06_08, { roughness: 0.42 });
  g.add(softBox({ x: mx, y: my, w: 160, h: 160 }, z, z + 26, plastic, 4));
  const dot = mat(0x2a_2d_32, { roughness: 0.7 });
  g.add(rectBox({ x: mx + 16, y: my + 16, w: 16, h: 16 }, z + 26, z + 26.5, dot));
  const legs: Bit[] = [],
    chips: Bit[] = [],
    ends: Bit[] = [];
  for (let k = 0; k < 6; k++) {
    const o = 22 + k * 24;
    legs.push(
      bit({ x: mx + o - 4, y: my - 12, w: 8, h: 14 }, z, z + 8),
      bit({ x: mx + o - 4, y: my + 158, w: 8, h: 14 }, z, z + 8),
      bit({ x: mx - 12, y: my + o - 4, w: 14, h: 8 }, z, z + 8),
      bit({ x: mx + 158, y: my + o - 4, w: 14, h: 8 }, z, z + 8),
    );
  }
  for (let k = 0; k < 5; k++) {
    for (const [x, y] of [
      [mx - 260 + k * 50, my + 180],
      [mx + 240 + k * 50 - 80, my + 100],
    ] as const) {
      chips.push(bit({ x, y, w: 30, h: 18 }, z, z + 12));
      ends.push(bit({ x, y, w: 7, h: 18 }, z, z + 13), bit({ x: x + 23, y, w: 7, h: 18 }, z, z + 13));
    }
  }
  const steel = mat(0xb9_ba_bf, { metalness: 0.85, roughness: 0.32 });
  g.add(softBox({ x: mx + 200, y: my + 10, w: 90, h: 46 }, z, z + 26, steel, 12));
  g.add(
    instanced(box, mat(0xb9_ba_bf, { metalness: 0.8, roughness: 0.4 }), legs),
    instanced(box, mat(0x13_15_18, { roughness: 0.5 }), chips),
    instanced(box, mat(0xb9_ba_bf, { metalness: 0.8, roughness: 0.4 }), ends),
  );
}

/** A capacitor standing at (x, y): its can, its top and the score across it. */
function capacitor(g: Group, x: number, y: number): void {
  const z = PCB_Z1;
  const can = mat(0x13_15_18, { roughness: 0.35, metalness: 0.2 }),
    lid = mat(0xb9_ba_bf, { metalness: 0.8, roughness: 0.4 });
  g.add(
    drum({ x, y, z0: z, z1: z + 96, r: 44, sides: SEG.disc }, can),
    drum({ x, y, z0: z + 96, z1: z + 97, r: 38, sides: SEG.disc }, lid),
  );
  const score = mat(0x2a_2d_32, { roughness: 0.6 });
  g.add(
    rectBox({ x: x - 34, y: y - 2, w: 68, h: 4 }, z + 97, z + 97.5, score),
    rectBox({ x: x - 2, y: y - 34, w: 4, h: 68 }, z + 97, z + 97.5, score),
  );
}

/** The hub in its place: everything from the tray's face out to the top of its headers. */
export function fanHub(): Group {
  const g = new Group(),
    h = FAN_HUB,
    headers = hubHeaders();
  const parts: Headers = { shell: [], floors: [], pins: [] };
  board(g, headers);
  headerRows(parts, headers);
  powerSocket(g, parts.pins);
  // the controller, its legs, a crystal, the passives and two capacitors
  const mx = h.x + h.w / 2 - 80,
    my = h.y + 250;
  controller(g, { mx, my });
  for (const x of [h.x + 180, h.x + 290]) {
    capacitor(g, x, my + 80);
  }
  g.add(
    instanced(box, mat(0x1d_1e_22, { roughness: 0.5 }), parts.shell),
    instanced(box, mat(0x05_06_08, { roughness: 0.85 }), parts.floors),
    instanced(box, mat(0xd4_af_5f, { metalness: 0.95, roughness: 0.28 }), parts.pins),
  );
  return g;
}
