// The monitor's body in 3D (props3d.ts `Monitor` adds the picture, its glass and the power light), at the machine's scale (23 units a mm, as every
// PC part, so it reads true beside the case; the room's furniture keeps its 18.7): an 18.5 in. office monitor (a 409 x 230 mm picture, the panel
// 430 x 260 mm) of a Dell E1916H's class. A 7.8 mm panel with a 5.2 mm frame on three sides and the maker's name on the chin; the back a rounded
// housing in three steps (the skirt off the panel's edge, the hump with its vents, rating label and lock slot, the boss the VESA 100 bracket
// screws to); the video socket and the power cord's strain relief at the bottom edge, where the cables leave (`monitorSeats`); five buttons under
// the chin's east end; a height-adjustable column with a cable hole through it; a rounded foot on four rubber pads.
import { BoxGeometry, Group, Mesh, PlaneGeometry } from 'three';
import { drawLockup } from '@/core/render/brands';
import { paint, rectBox, softBox } from '@/core/render/three/geometry';
import type * as geometryTypes from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { base, bracket, housing, stem } from './monitorback';
import type * as backTypes from './monitorback';
import { along, FOOT_T, MM, PAD, strainRelief } from './monitorparts';
import type * as partTypes from './monitorparts';

type V3 = [number, number, number];

/** A box of the monitor for the cables to go round: a layout rect and a depth range. */
export interface MonitorBox {
  r: geometryTypes.RectLike;
  z0: number;
  z1: number;
}

/** Where the monitor's parts go (layout x and y, depth z; from the panel `m`, the desk top `deskY` and the panel's back `z0`). */
export interface MonitorPlan {
  panel: MonitorBox;
  /** The housing's hump, and the boss with the bracket and its screws on it. */
  hump: MonitorBox;
  boss: MonitorBox;
  /** The VESA bracket's middle (layout). */
  vesa: { x: number; y: number };
  /** The stand: the column with the hinge block on its front, and the foot with its pads. */
  column: MonitorBox;
  foot: MonitorBox;
}

export function monitorPlan(m: geometryTypes.RectLike, deskY: number, z0: number): MonitorPlan {
  const cx = m.x + m.w / 2,
    vesa = { x: cx, y: m.y + m.h * 0.42 };
  const hump: MonitorBox = {
    r: { x: m.x + m.w * 0.12, y: m.y + m.h * 0.07, w: m.w * 0.76, h: m.h * 0.8 },
    z0: z0 - 25.7 * MM,
    z1: z0,
  };
  const boss: MonitorBox = {
    r: { x: vesa.x - 77.5 * MM, y: vesa.y - 77.5 * MM, w: 155 * MM, h: 155 * MM },
    z0: z0 - 37 * MM,
    z1: hump.z0,
  };
  // the column: 70 x 30 mm, behind the bracket and its hinge block, from over the bracket down into the foot
  const top = vesa.y - 75 * MM,
    column: MonitorBox = {
      r: { x: cx - 35 * MM, y: top, w: 70 * MM, h: deskY - PAD - FOOT_T + 3.2 * MM - top },
      z0: z0 - 70.6 * MM,
      z1: z0 - 35 * MM,
    };
  // the foot: 200 x 165 mm, the column at its back, its front 74 mm out in front of the panel
  const foot: MonitorBox = {
    r: { x: cx - 100 * MM, y: deskY - PAD - FOOT_T, w: 200 * MM, h: FOOT_T + PAD },
    z0: z0 - 90.9 * MM,
    z1: z0 + 74.1 * MM,
  };
  return { panel: { r: m, z0, z1: z0 + 180 }, hump, boss, vesa, column, foot };
}

/**
 * The video socket and the power cord's exit, under the panel's east end (layout `VIDEO_SOCKET` and `MONITOR_POWER`, 388 and 900 design units in
 * from its east edge): 8.6 mm up inside the housing, 1 mm behind the panel, the cable leaving down and back toward the wall.
 */
export function monitorSeats(
  m: geometryTypes.RectLike,
  z0: number,
): { video: partTypes.MonitorSeat; power: partTypes.MonitorSeat } {
  const k = m.w / 3300,
    y = -(m.y + m.h - 8.6 * MM),
    axis: V3 = [0, -0.6, -0.8];
  return {
    video: { at: [m.x + m.w - 388 * k, y, z0 - 1.1 * MM], axis },
    power: { at: [m.x + m.w - 900 * k, y, z0 - 1.1 * MM], axis },
  };
}

/** The video cable's plug at the monitor: a real HDMI plug's moulded boot, 21 x 10.5 mm, 32 mm of it out of the socket (plugs3d.ts `hdmiPlug`). */
export const MONITOR_PLUG = { w: 21 * MM, h: 10.5 * MM, l: 32 * MM };

/** The body: everything but the picture, its glass and the power light. `screen` is the picture's rect. */
export function monitorBody(
  m: geometryTypes.RectLike,
  screen: geometryTypes.RectLike,
  { deskY, z0 }: { deskY: number; z0: number },
): Group {
  const R = new Group(),
    p = monitorPlan(m, deskY, z0);
  const mats: backTypes.MonitorMats = {
    shell: mat(0x2a_2d_32, { roughness: 0.45, metalness: 0.2 }),
    back: mat(0x2a_2d_32, { roughness: 0.6 }),
    dark: mat(0x13_15_18, { roughness: 0.75 }),
    rubber: mat(0x05_06_08, { roughness: 0.92 }),
    steel: mat(0x95_9a_a3, { metalness: 0.8, roughness: 0.35 }),
  };
  front(R, { panel: p.panel, screen }, mats);
  housing(R, p, mats);
  bracket(R, p, mats);
  stem(R, { p, deskY }, mats);
  base(R, { p, deskY }, mats);
  ports(R, monitorSeats(m, z0), mats);
  return R;
}

/** The panel from the front: the slab, the glass's border, the maker's name and the buttons. */
function front(
  R: Group,
  { panel, screen }: { panel: MonitorBox; screen: geometryTypes.RectLike },
  { shell, dark }: backTypes.MonitorMats,
): void {
  const { r: m, z0 } = panel,
    cx = m.x + m.w / 2,
    by = m.y + m.h;
  const black = mat(0x05_06_08, { roughness: 0.25 });
  // the panel: a 7.8 mm slab, the glass's black border inside its 5.2 mm frame, round the picture down to the chin
  R.add(softBox(m, z0, z0 + 180, shell, 50));
  const F = 120,
    glassBot = screen.y + screen.h + 30;
  R.add(rectBox({ x: m.x + F, y: m.y + F, w: m.w - 2 * F, h: glassBot - (m.y + F) }, z0 + 176, z0 + 181, black));
  // the maker's lockup on the chin (`brands/hikari.ts`), in one grey
  const name = paint({ w: 512, h: 64 }, (c, w, h) => {
    drawLockup(c, 'hikari', { x: w / 2, y: h / 2, h: h * 0.72, ink: '#9aa1a9', acc: null, align: 'center' });
  });
  const logo = new Mesh(
    new PlaneGeometry(1400, 175),
    mat(0xff_ff_ff, { map: name, transparent: true, roughness: 0.4, metalness: 0.3 }),
  );
  logo.position.set(cx, -(glassBot + by) / 2, z0 + 181);
  R.add(logo);
  // five buttons under the chin's east end (the power button the last, by the light)
  for (let k = 0; k < 5; k++) {
    R.add(
      softBox({ x: m.x + m.w - 2050 + k * 330, y: by - 4, w: k === 4 ? 230 : 190, h: 34 }, z0 + 50, z0 + 140, dark, 12),
    );
  }
}

/** The ports at the bottom edge: the video socket's dark surround the plug leaves through, the power cord's ribbed boot. */
function ports(
  R: Group,
  seat: { video: partTypes.MonitorSeat; power: partTypes.MonitorSeat },
  { dark, rubber }: backTypes.MonitorMats,
): void {
  const surround = new BoxGeometry(MONITOR_PLUG.w + 6.4 * MM, MONITOR_PLUG.h + 4.8 * MM, 6.7 * MM);
  R.add(along(new Mesh(surround, dark), seat.video, 1.2 * MM));
  const boot = new Mesh(strainRelief(), rubber);
  R.add(along(boot, seat.power, 0));
}
