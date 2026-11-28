// A board or a router in the showcase (showcase.ts).
import { Group } from 'three';
import type * as threeTypes from 'three';
import type { Theme } from '@/core/render/theme';
import { BOARD_TIERS } from '@/features/board/sim/specs';
import { boardModel } from '../boardmodel3d';
import { routerModel } from '../router3d';
import { routerInsides } from '../routerinside3d';
import { centred, upright, withArt, withLayout } from './stand';

/** The board of this tier, or null where there is none. */
export function boardShowcase(tier: number, T: Theme): threeTypes.Object3D | null {
  return tier < BOARD_TIERS.length
    ? upright(withLayout(() => withArt((art) => boardModel(art, T, tier).root), tier))
    : null;
}

/**
 * The router of a tier with the board that lies in its shell, as the room's shelf shows it (`routerInsides`): the shell fades away as the camera comes in and the board shows through,
 * then the SoC's lid fades over the die and its floorplan shows.
 */
export function routerShowcase(tier: number, T: Theme): threeTypes.Object3D {
  return centred(
    withArt((art) => {
      const g = new Group(),
        m = routerModel(tier, { drive: [] });
      g.add(m.root);
      routerInsides(art, T, { tier, parent: g, model: m });
      return g;
    }),
  );
}
