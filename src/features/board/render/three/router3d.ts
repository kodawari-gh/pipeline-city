/* oxlint-disable import/max-dependencies -- one model, assembled from the router's part builders */
// The router as a 3D model (docs/render/net.md "The router"): one builder for the gallery's showcase and its stills, the Build my PC studio's wall
// (`studiowall3d.ts`) and the room's shelf (`room3d/router.ts`), so a router reads the same in all three. Four tiers: the home router (two aerials, four lights),
// the gigabit one (stouter aerials, a satin front, vents), the 10G switch-router (no aerials, a lit bar, fins) and the edge router (a rack unit: ears, two
// rows of lights). Every tier has the same five front ports in a row, the first LAN east, the WAN west, so a cord's plug seats in the same place on every tier: a real
// RJ45 jack each at real size (`rj45jack3d.ts`), but the edge router's five ports, which run at 40G, are QSFP+ cages (`qsfp3d.ts`: a real edge router has no copper port,
// and its WAN takes the 20 Gbit/s backbone plan). relay makes it (docs/brands/relay.md): its lockup is debossed in the top.
// The frame: x east, y up (0 is the shelf), z toward the viewer (0 is the front); the east end of the body at x = 0. 23 units a mm (`MM`).
import { Group } from 'three';
import type * as threeTypes from 'three';
import { post, softBox, SEG } from '@/core/render/three/geometry';
import type * as geometryTypes from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { ROUTER_SPOT } from '../layout/layout';
import type { PortKind } from './plugs3d';
import { qsfpLook } from './qsfp3d';
import { jackLamp, springGold } from './rj45jack3d';
import type * as rj45jack3dTypes from './rj45jack3d';
import { FOOT, LED_ON, lay, qsfpPorts, ROUTER_FLOOR, ROUTER_UNDER, routerJack, SEAM } from './routerdims3d';
import { cageIn, jackIn, jackRow } from './routerjacks3d';
import { rearPanel } from './routerrear3d';
import { must } from '@/core/render/must';
import { aerials, body, breathingSlots, ears, legendDecal, LOOK, statusLights, topDetail } from './routershell3d';
import type * as routershellTypes from './routershell3d';

export { CAGE, LED_ON, PITCH, qsfpPorts, RJ, ROUTER_FLOOR, ROUTER_UNDER, routerJack } from './routerdims3d';

/** The kind of a router's ports (every port of a tier is of one kind, the WAN too): the edge router's are QSFP+ cages, the other tiers' RJ45 jacks. No router: an RJ45 one. */
export const routerPort = (tier: number | null): PortKind => (qsfpPorts(tier ?? 0) > 0 ? 'qsfp' : 'rj45');
/** The body's depth in the studio and the gallery (every tier: its jacks stand in the same place). */
export const ROUTER_BODY = 2240;
/** The router's size by tier (1 to 4): the body's width and its height from the shelf (the feet and the rack ears in them, the aerials not). */
export const ROUTER_SIZE: Readonly<Record<number, { w: number; h: number }>> = {
  1: { w: 2700, h: 620 },
  2: { w: 3000, h: 700 },
  3: { w: 3300, h: 760 },
  4: { w: 3800, h: 1000 },
};

/** The router's tier of a game's router id (`router2` is 2), or null. */
export const routerTier = (id: string | null | undefined): number | null => {
  const k = /^router(?<tier>\d+)$/u.exec(id ?? '');
  return k ? Number(k[1]) : null;
};

/** The jacks' lamps: the link's green and the traffic's amber. */
const LINK = 0x58_e0_8a,
  ACT = 0xff_b5_47;

/**
 * Where the room stands the router of `tier` in its spot (`room3d/router.ts`; the detailed view's panel lies over its front, `machine3d.ts`): the one scale that fits its box in the spot,
 * how far its front stands out of the wall, and its front bezel in the room's layout units (x east, y down).
 */
export function routerFit(
  tier: number,
  spot: geometryTypes.RectLike = ROUTER_SPOT,
): { k: number; front: number; face: geometryTypes.RectLike } {
  const t = ROUTER_SIZE[tier] ? tier : 1,
    size = must(ROUTER_SIZE[t], 'router size'),
    k = Math.min(spot.w / size.w, spot.h / size.h);
  return {
    k,
    front: t >= 4 ? 1500 : 1400,
    face: {
      x: spot.x + spot.w - k * size.w,
      y: spot.y + spot.h - k * size.h,
      w: k * size.w,
      h: k * (size.h - ROUTER_UNDER),
    },
  };
}

/** Where the room stands the router of `tier`: `routerFit`'s scale and front, the depth its model is built to (the wall's 300 behind it), and where its east end meets the shelf (the room's layout units, y down). */
export interface RouterStand {
  k: number;
  front: number;
  face: geometryTypes.RectLike;
  depth: number;
  ox: number;
  oy: number;
}
export function routerStand(tier: number, spot: geometryTypes.RectLike = ROUTER_SPOT): RouterStand {
  const fit = routerFit(tier, spot);
  return { ...fit, depth: (fit.front - 300) / fit.k, ox: spot.x + spot.w, oy: spot.y + spot.h };
}

export interface RouterOpts {
  /** The body's depth (default `ROUTER_BODY`): the room's shelf is shallower. */
  depth?: number;
  /** The springs and the comb in the jacks' mouths (default true): Low leaves them out. */
  fine?: boolean;
  /** The back panel (default true): a router against a wall shows none of it. */
  rear?: boolean;
  /** The jacks the scene lights (index as `routerJack`; default all five). Each has a pair of lamps of its own, all out as built; the others have a plain dark lens, so a jack nothing lights costs no draw. */
  drive?: readonly number[];
}

export interface RouterModel {
  root: Group;
  /** What the room fades to show the board inside (`setRouterShell`): the shell, the front bezel with its lights and legend, the aerials, the ears. Its materials are its own. The jacks, the plinth and the feet stay. */
  shell: Group;
  /** The body's size as built: width, height (from the shelf) and depth. */
  size: { w: number; h: number; depth: number };
  /** The status lights: one material for the lights of the front and the lit bar. */
  status: threeTypes.MeshStandardMaterial[];
  /** The two lights of each front jack (index as `routerJack`: 0 the first LAN, 4 the WAN), null for a jack the scene does not drive (`drive`). All out as built: the scene lights them from the link's frames (`jackleds.ts`). */
  jacks: (rj45jack3dTypes.JackLamps | null)[];
}

/** The materials of a tier's body: the shell and the front (one where they are one paint), the feet and the plinth, the dark of a slot or a lens, the steel of a jack. */
function routerMats(L: routershellTypes.Look) {
  const shell = mat(L.tone, { metalness: L.metal, roughness: L.rough });
  const front =
    L.plate === L.tone && L.pMetal === L.metal && L.pRough === L.rough
      ? shell
      : mat(L.plate, { metalness: L.pMetal, roughness: L.pRough });
  const plinth = mat(0x13_15_18, { roughness: 0.8 }),
    rubber = mat(0x05_06_08, { roughness: 0.95 }),
    dark = mat(0x05_06_08, { roughness: 0.8 });
  const lens = mat(0x13_15_18, { roughness: 0.25, metalness: 0.1 }),
    steel = mat(0x95_9a_a3, { metalness: 0.8, roughness: 0.44 });
  const led = mat(0x13_15_18, { emissive: L.led, emissiveIntensity: LED_ON, roughness: 0.3 });
  return { shell, front, plinth, rubber, dark, lens, steel, led };
}

/** The plinth under the body and its four feet. */
function base(g: Group, { w, D }: routershellTypes.ShellCtx, m: ReturnType<typeof routerMats>): void {
  const slab = lay([-w + 70, -70], [FOOT, ROUTER_FLOOR]);
  g.add(softBox(slab, -D + 90, -70, m.plinth, 30));
  for (const x of [-170, -w + 170]) {
    for (const z of [-200, -D + 200]) {
      g.add(post({ x, y: 0, z, r: 70, h: FOOT, sides: SEG.smallDisc }, m.rubber));
    }
  }
}

/**
 * The five jacks. One the scene lights has two lamps of its own, all out as built: the link's state and its frames light them (`jackleds.ts`), never this builder.
 * One it does not has a dark lens and no lamp.
 */
function frontJacks(
  g: Group,
  steel: threeTypes.Material,
  { t, fine, drive }: { t: number; fine: boolean; drive: readonly number[] },
): (rj45jack3dTypes.JackLamps | null)[] {
  const insert = mat(0x13_15_18, { roughness: 0.9 }),
    contact = springGold(),
    off = mat(0x13_15_18, { roughness: 0.3 }),
    driven = new Set(drive);
  const jacks = [0, 1, 2, 3, 4].map((k): rj45jack3dTypes.JackLamps | null =>
    driven.has(k) ? { link: jackLamp(LINK), act: jackLamp(ACT) } : null,
  );
  const nq = qsfpPorts(t),
    row = jackRow(),
    cages = nq ? qsfpLook(steel) : null;
  for (const [k, j] of jacks.entries()) {
    const [x, y, z] = routerJack(k),
      spot = { x, y, face: z },
      lamps = { link: j?.link ?? off, act: j?.act ?? off };
    if (cages && k < nq) {
      cageIn(row, spot, { look: cages, lamps, fine });
    } else {
      jackIn(row, spot, { look: { shell: steel, insert, contact, ...lamps }, fine });
    }
  }
  g.add(row);
  return jacks;
}

/** The options of a model with their defaults. */
const withDefaults = (o: RouterOpts) => ({
  D: Math.max(o.depth ?? ROUTER_BODY, SEAM + 500),
  fine: o.fine ?? true,
  rear: o.rear ?? true,
  drive: o.drive ?? [0, 1, 2, 3, 4],
});

/** The router of a tier (1 to 4; any other is the home router), built in its own frame. */
export function routerModel(tier: number, o: RouterOpts = {}): RouterModel {
  const t = LOOK[tier] ? tier : 1,
    L = must(LOOK[t], 'router look'),
    { w, h } = must(ROUTER_SIZE[t], 'router size');
  const { D, fine, rear, drive } = withDefaults(o);
  const g = new Group(),
    sh = new Group();
  g.add(sh);
  // (the shell group fades alone, `RouterModel.shell`: none of its materials is a jack's)
  const m = routerMats(L),
    c: routershellTypes.ShellCtx = { t, L, w, h, D, ...m };
  body(sh, c);
  base(g, c, m);
  const jacks = frontJacks(g, m.steel, { t, fine, drive });
  legendDecal(sh);
  statusLights(sh, c);
  breathingSlots(sh, c);
  topDetail(sh, c);
  aerials(sh, c);
  ears(sh, c);
  // (the back panel's materials are its own too: the room fades the shell, never the back)
  if (rear) {
    rearPanel(
      g,
      { t, w, D },
      {
        dark: mat(0x05_06_08, { roughness: 0.8 }),
        steel: mat(0x95_9a_a3, { metalness: 0.8, roughness: 0.44 }),
        plinth: m.plinth,
      },
    );
  }
  return { root: g, shell: sh, size: { w, h, depth: D }, status: [m.led], jacks };
}
