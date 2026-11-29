/* oxlint-disable import/no-mutable-exports -- live bindings: `placeDesk` reassigns them on each layout tier */
// What stands outside the case: the monitor, the wall and desk props, the network props, and the rear I/O's cable ports.

import * as boardlayout from './boardlayout';
import * as boardBind from './boardBind';
import type * as base from './base';
import * as caseBind from './caseBind';

type Rect = base.Rect;

// ---- monitor (west of the board, big, 16:9 screen) ----
/** The monitor is drawn and laid out at its design size (3300 x 1995, screen 3120 x 1755) and scaled by this factor: an 18.5 inch monitor (9900 units, 430 mm at the machine's 23 units a mm, as every PC part; its 3D body is `monitor3d.ts`) next to the case. */
export const MONITOR_K = 3;
/** The monitor's east edge: the gap between it and the case holds the mug, then the cables' trunks by the case's rear wall. */
export const MONITOR_EAST: number = boardlayout.IO_X - 2300;
/** The screen's design size: the text and the OS screen are laid out in it, inside a container scaled by `MONITOR_K`. */
export const SCREEN_D: { w: number; h: number } = { w: 3120, h: 1755 };
/** Furniture that follows the case tier (the desk top is where the case's feet stand): the feet, the desk slab's thickness and the height of the space under it. */
export const FOOT = 110,
  DESK_SLAB = 340,
  DESK_UNDER = 2800;
/** The monitor's foot ends this far under its bezel (`monitorArt`: the foot ends 400 design units down): it stands on the desk. */
export const MON_STAND: number = 400 * MONITOR_K;
/** The desk top, and the y where the dark under the desk is complete (no floor is drawn): both follow the case. */
export let DESK_Y = 3610,
  FLOOR_Y: number = 3610 + DESK_SLAB + DESK_UNDER;
/** The monitor stands on its foot on the desk, so it follows the desk (the case tier). */
export let MONITOR: Rect = { x: MONITOR_EAST - 3300 * MONITOR_K, y: -6450, w: 3300 * MONITOR_K, h: 1995 * MONITOR_K };
export let SCREEN: Rect = {
  x: MONITOR.x + 90 * MONITOR_K,
  y: MONITOR.y + 80 * MONITOR_K,
  w: 3120 * MONITOR_K,
  h: 1755 * MONITOR_K,
};
/** Y of the HDMI port on the rear I/O (the video cable leaves it west, runs down the gap and enters the monitor from below). */
export const VIDEO_Y = -1150;
/** The monitor's video socket is in its underside, mouth facing down: `y` is the mouth (the plug's nose), `x` its centre. */
export let VIDEO_SOCKET: { x: number; y: number } = { x: 0, y: 0 };
/** The video cable's run under the monitor (y, above its foot) and its vertical run in the gap between the monitor and the case (x). */
export let VIDEO_RUN_Y = 0;
export const VIDEO_TRUNK_X: number = boardlayout.IO_X - 520;
/** The monitor's mains inlet, also in its underside, west of the video socket and over the foot's east end (the mouth). */
export let MONITOR_POWER: { x: number; y: number } = { x: 0, y: 0 };

// ---- assembly props: the USB key tray, the power button, the USB port ----
/**
 * The USB key rack: two rails of hooks on the wall above the monitor, five hooks a rail (10: the queue cap), a lanyard from each hook to its stick,
 * which hangs straight down (its connector pointing at the ground). The lower rail is staggered half a pitch, so its sticks hang between the upper
 * rail's. It is a wall thing with the monitor (the monitor moves with the desk, so does the rack), above the router's reach and clear of the
 * monitor's top. `TRAY` is the whole area (the rails and where the sticks hang).
 */
const TRAY_W = 3700,
  TRAY_H = 2460;
export const TRAY_COLS = 5,
  TRAY_ROWS = 2;
/** The rack's geometry: the hooks' pitch along a rail, how far the lower rail is under the upper, the lanyard's length, and the hooks' height under the rack's top. */
export const HOOK_PITCH = 660,
  ROW_DROP = 700,
  LANYARD = 380,
  HOOK_Y = 260;
export let TRAY: Rect = { x: 0, y: 0, w: TRAY_W, h: TRAY_H };
/**
 * The letterbox on the wall between the router's shelf and the case: where a finished key's letter is posted (`mail.ts`). A wall thing like
 * the rack, so it follows the monitor (the case tier); clear of the router, the clock, the LAN cable's row below it and the case.
 */
const OUTBOX_W = 1000,
  OUTBOX_H = 800;
export let OUTBOX: Rect = { x: 0, y: 0, w: OUTBOX_W, h: OUTBOX_H };

/** The USB-A port on the rear I/O panel that keys plug into (its mouth faces west). */
export const USB_PORT: Rect = { x: boardlayout.IO_X + 18, y: -54, w: 290, h: 108 };
/** HDMI socket on the rear I/O panel (the video plug goes here). */
export const HDMI_PORT: Rect = { x: boardlayout.IO_X, y: VIDEO_Y - 60, w: 240, h: 120 };

// ---- network props (docs/render/net.md "Network"): the router stands on a shelf above the monitor, the ISP's wall plate is under the desk by the power socket ----
/** Scale of the network props (router, wall plate) against their design size. */
export const NET_K = 1.45;
/** The router is right-aligned to this x on its shelf (its footprint depends on the tier). */
export const ROUTER_EAST: number = MONITOR_EAST - 300;
/** The shelf line the router stands on (above the monitor, so it follows the desk), and the y where the cables turn after leaving their sockets. */
export let SHELF_Y = -2480;
export let ROUTER_SPOT: Rect = {
  x: ROUTER_EAST - 1600 * NET_K,
  y: SHELF_Y - 420 * NET_K,
  w: 1600 * NET_K,
  h: 420 * NET_K,
};
/**
 * The router's LAN jack on its east side, its face's middle (layout x and y, depth z): a compact jack (rj45jack3d's `jackFace`) standing 14 proud
 * of the side. Room3d's router has it; the LAN lead's plug stays in it (machine3d).
 */
export const routerLan = (): { x: number; y: number; z: number } => ({
  x: ROUTER_SPOT.x + ROUTER_SPOT.w + 14,
  y: ROUTER_SPOT.y + ROUTER_SPOT.h * 0.6,
  z: 800,
});
/** The power socket plate on the wall under the desk (two outlets: the monitor's, the PC's). */
/** Where the PC's mains cord drops: it leaves the plug's tail (the plug is 330 long, the cord turns down 150 beyond it) and falls straight to its outlet. */
export const PC_CORD_X: number = boardlayout.IO_X - 476;
const POWER_PLATE_W = 1500,
  PC_OUTLET_AT = 0.72;
export let POWER_PLATE: Rect = { x: PC_CORD_X - POWER_PLATE_W * PC_OUTLET_AT, y: 0, w: POWER_PLATE_W, h: 800 };
/** The ISP's wall plate, under the desk next to the power socket, its jack position (bottom edge, `WALL_Y`) and the y of the ISP cable's turn under the desk (the cable then runs up behind the desk, the riser and the monitor to the router). */
const WALL_PLATE_X = boardlayout.IO_X - 2690;
export let WALL_PLATE: Rect = { x: WALL_PLATE_X, y: 0, w: 460 * NET_K, h: 420 * NET_K };
export let WALL_Y = 0;
export let WALL_JACK: { x: number; y: number } = { x: WALL_PLATE.x + WALL_PLATE.w / 2, y: 0 };
export let ISP_ROW_Y = 0;
/** The ISP's wall plate as the 3D room draws it: on the column under the letterbox, right of the monitor (layout units, y down). The network lens hangs its words on it. */
export const ispPlate = (): Rect => ({
  x: OUTBOX.x + (OUTBOX.w - WALL_PLATE.w) / 2,
  y: -1700,
  w: WALL_PLATE.w,
  h: WALL_PLATE.h,
});
/** Vertical run of the ethernet cable in the gap between the monitor and the case (west of the PC's power plug and cord; a plugged key is drawn over it). */

/** Onboard ethernet jack on the rear I/O (mouth faces west) and the plug length of an ethernet plug. */

export const ETH0_RECT: Rect = { x: boardlayout.IO_X + 10, y: -1622, w: 170, h: 124 };

/** NIC card geometry: the bracket sits at the board's west edge, the jack pokes out of it (mouth faces west); `i` is the PCIe slot index. */
export const nicY = (i: number): number => {
  const rail = boardBind.PCIE_RAILS[i];
  if (!rail) {
    throw new Error(`no PCIe slot ${i}`);
  }
  return rail.y + 30;
};
export const NIC_BRACKET_X: number = boardlayout.BD_X - 30;
export const nicJack = (i: number): Rect => ({ x: boardlayout.BD_X - 200, y: nicY(i) - 62, w: 170, h: 124 });
/** A graphics card's display port on the rear plate, at the height of its slot (the video cable's plug goes in here instead of the board's HDMI port, `HDMI_PORT`). */
export const gpuPort = (i: number): Rect => ({
  x: HDMI_PORT.x,
  y: nicY(i) - HDMI_PORT.h / 2,
  w: HDMI_PORT.w,
  h: HDMI_PORT.h,
});
/** A NIC's length from the board's west edge: real low-profile cards, 115, 135 and 145 mm (23 units a mm). */
export const NIC_LEN: Record<string, number> = { 'nic-gbe': 2645, 'nic-10g': 3105, 'nic-40g': 3335 };
export const nicRect = (i: number, visual: string): Rect => ({
  x: nicJack(i).x,
  y: nicY(i) - 98,
  w: boardlayout.BD_X - nicJack(i).x + (NIC_LEN[visual] ?? 1500),
  h: 196,
});

/**
 * Everything the camera should see at once (board, PSU, monitor, cables, tray): the content box, tightly. Its
 * extent is the monitor / tray column on the west (x -7500) and the case's east wall (x 5260), and the case top (y -3100) to
 * the feet (y 4360). Nothing else in the scene reaches outside it (the device bake uses it as its frame).
 */
export let WORLD: Rect = { x: MONITOR.x - 80, y: -3140, w: 5300 - (MONITOR.x - 80), h: 7540 };
/** Fit margin for the overview (`fit(WORLD, OVERVIEW_MARGIN)`): the content fills the free area, with a small border. */

/** A free area narrower than this (width over height) is a phone held upright: the overview frames the case alone (`overviewFrame`). */
export const PORTRAIT_ASPECT = 0.8;
/**
 * What the overview frames in a free area of this aspect (width over height). A wide or square area gets the whole scene (`WORLD`), down
 * to the foot of the wall plate under the desk (it shows the internet plan and is where the cable goes). A tall one (under
 * `PORTRAIT_ASPECT`) gets the case alone, from its top to the desk: the whole scene would be a thin strip there. The player pans west to
 * the monitor and the key tray (the camera's bounds are the room).
 */
export function overviewFrame(aspect: number): Rect {
  if (aspect < PORTRAIT_ASPECT) {
    const c = caseBind.CASE;
    return { x: c.x - 200, y: c.y - 200, w: c.w + 400, h: DESK_Y - c.y + 400 };
  }
  return { x: WORLD.x, y: WORLD.y, w: WORLD.w, h: Math.max(WORLD.h, WALL_PLATE.y + WALL_PLATE.h + 200 - WORLD.y) };
}

/**
 * What the far board texture covers: the board and its rear I/O plate (the plate stands in the case's west wall, outside the board's own
 * rectangle), `pad` around both. Without the plate the far view lost the back panel and the ports the plugs go into.
 */
export function boardBakeFrame(bd: Rect, io: Rect, pad = 40): Rect {
  const x0 = Math.min(bd.x, io.x) - pad,
    y0 = Math.min(bd.y, io.y) - pad,
    x1 = Math.max(bd.x + bd.w, io.x + io.w) + pad,
    y1 = Math.max(bd.y + bd.h, io.y + io.h) + pad;
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** The monitor stands on the desk; its sockets are in its underside. */
function placeMonitor(): void {
  const mw = 3300 * MONITOR_K,
    mh = 1995 * MONITOR_K;
  MONITOR = { x: MONITOR_EAST - mw, y: DESK_Y - MON_STAND - mh, w: mw, h: mh };
  SCREEN = { x: MONITOR.x + 90 * MONITOR_K, y: MONITOR.y + 80 * MONITOR_K, w: 3120 * MONITOR_K, h: 1755 * MONITOR_K };
  const by = MONITOR.y + MONITOR.h;
  VIDEO_SOCKET = { x: MONITOR.x + mw - 388 * MONITOR_K, y: by }; // where the cable comes out from behind the bezel (its end is built into the monitor)
  VIDEO_RUN_Y = by + 700;
  MONITOR_POWER = { x: MONITOR.x + mw - 900 * MONITOR_K, y: by }; // where its cord comes out from behind the monitor (built in as well)
}

/** The tray, the letterbox, the router and the plates follow the monitor and the floor. */
function placeProps(): void {
  TRAY = { x: MONITOR.x + 1700, y: MONITOR.y - 2800, w: TRAY_W, h: TRAY_H };
  OUTBOX = { x: boardlayout.IO_X - 1900, y: MONITOR.y - 1900, w: OUTBOX_W, h: OUTBOX_H };
  SHELF_Y = MONITOR.y - 700;
  ROUTER_SPOT = { x: ROUTER_EAST - 1600 * NET_K, y: SHELF_Y - 420 * NET_K, w: 1600 * NET_K, h: 420 * NET_K };
  POWER_PLATE = { x: PC_CORD_X - POWER_PLATE_W * PC_OUTLET_AT, y: FLOOR_Y - 1750, w: POWER_PLATE_W, h: 800 };
  WALL_PLATE = { x: WALL_PLATE_X, y: FLOOR_Y - 1750, w: 460 * NET_K, h: 420 * NET_K };
  WALL_Y = WALL_PLATE.y + WALL_PLATE.h;
  WALL_JACK = { x: WALL_PLATE.x + WALL_PLATE.w / 2, y: WALL_Y };
  ISP_ROW_Y = WALL_Y + 360;
}

/** The desk top is where the case's feet stand; the monitor, the key tray, the router and the plates all follow it. */
export function placeDesk({ ce, top, bottom }: caseBind.CaseEdges): void {
  DESK_Y = bottom + FOOT;
  FLOOR_Y = DESK_Y + DESK_SLAB + DESK_UNDER;
  placeMonitor();
  placeProps();
  const wx = MONITOR.x - 120,
    wy = Math.min(top - 40, ROUTER_SPOT.y - 60, TRAY.y - 80);
  WORLD = { x: wx, y: wy, w: ce + 40 - wx, h: bottom + 150 - wy };
}
