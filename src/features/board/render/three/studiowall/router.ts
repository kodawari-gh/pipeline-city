// The router of a tier on the shelf of the studio's wall (studiowall3d.ts).
import { Group } from 'three';
import { builtinTheme } from '@/core/render/theme';
import type { ArtSet } from '../artset3d';
import { LED_ON, ROUTER_BODY, routerModel } from '../router3d';
import type * as routerTypes from '../router3d';
import { routerInsides } from '../routerinside3d';
import type { WallNet, WallPlan } from './plan';

/** The router as built: its group, its lights and, with an art set, what takes its board away again. */
export type ShelfRouter = Pick<routerTypes.RouterModel, 'status' | 'jacks'> & {
  group: Group;
  insides: (() => void) | null;
};

/** How bright the router's front row is: it is the router's power, lit with a plan on its line, dim without. */
export function statusLevel({ router, isp }: WallNet): number {
  if (router === null) {
    return 0;
  }
  return isp === null ? LED_ON * 0.4 : LED_ON;
}

/**
 * The shared model (router3d.ts): its east end, feet and front on the shelf's plan; the wall hides its back, so it has none; the first LAN jack and the WAN
 * jack have lights of their own, all out until `lights` sets them: the PC's cord and the patch lead go there, the other three jacks have no cable.
 */
export function shelfRouter({ router: r }: WallPlan, tier: number, art: ArtSet | undefined): ShelfRouter {
  const m = routerModel(tier, { depth: ROUTER_BODY, rear: false, drive: [0, 4] }),
    group = new Group();
  // (the board lies in the shell, in the router's frame: one group places both)
  const rig = new Group();
  rig.position.set(r.east, r.base, r.front);
  rig.add(m.root);
  group.add(rig);
  const insides = art ? routerInsides(art, builtinTheme(), { tier, parent: rig, model: m }) : null;
  group.name = 'wall.router';
  return { group, status: m.status, jacks: m.jacks, insides };
}
