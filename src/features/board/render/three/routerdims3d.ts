// The measures of the router's front that its model's parts share (`router3d.ts`, `routerjacks3d.ts`, `routershell3d.ts`).
import type * as geometryTypes from '@/core/render/three/geometry';
import type { V3 } from '@/core/render/three/rope';
import { MM } from './pcbkit3d';
import { QSFP } from './qsfp3d';

/** An RJ45 jack's face, real size (`jackFace`: 13.75 mm over its span's depth), how deep its insert goes. */
export const RJ = { w: 13.75 * MM, h: 10.7 * MM, deep: 15.5 * MM } as const;
/** A QSFP+ cage's face on the edge router's front, real size (`qsfpFace`: 18.95 mm across, 10 tall; a real cage is longer, this one is as deep as the jacks' inserts). */
export const CAGE = { w: QSFP.cage.w * MM, h: QSFP.cage.h * MM, deep: RJ.deep } as const;
/** How many of the front's five ports (from the first LAN) are QSFP+ cages on a tier: all five of the edge router's, its WAN port too; the other tiers have RJ45 jacks. */
export const qsfpPorts = (tier: number): number => (tier === 4 ? 5 : 0);
/** The pitch of the router's jacks. */
export const PITCH = 440;

/** The face of the front jack `k` (0 the first LAN, 4 the WAN) in the router's frame: its middle, and its face's z (3 behind the front). */
export const routerJack = (k: number): V3 => [-(520 + k * PITCH), 320, -3];

/** How bright a lit status light is: above this a cyan light blooms to white. */
export const LED_ON = 1.4;
/** The shell's underside: the front bezel stands from here up (the foot and the plinth are under it). */
export const ROUTER_UNDER = 110;
/** The foot's height, and how deep the front bezel is (the jacks' inserts end inside it). */
export const FOOT = 40,
  SEAM = RJ.deep + 80;
/** The plinth's top: what the board's standoffs stand on (`routerboard3d.ts`). */
export const ROUTER_FLOOR = ROUTER_UNDER + 30;

/** A box of the router's frame (y up) as a layout rect (y down), for the builders of `geometry.ts`. */
export const lay = (
  [x0, x1]: readonly [number, number],
  [y0, y1]: readonly [number, number],
): geometryTypes.RectLike => ({
  x: x0,
  y: -y1,
  w: x1 - x0,
  h: y1 - y0,
});
