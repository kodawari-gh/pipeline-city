// A card with the floorplans its dies wear (card3d.ts builds its body).
import type { Theme } from '@/core/render/theme';
import { FINISH } from '@/core/render/three/artlod';
import type * as geometryTypes from '@/core/render/three/geometry';
import { nicDie } from '@/features/network/render/nic/nicart';
import { nicGeo } from '@/features/network/render/nic/niclayout';
import { LV_DIE } from './artset3d';
import type * as artset3dTypes from './artset3d';
import { card3d } from './card3d';
import { dieArt } from './carddieart3d';
import type * as cardtypes from './cardtypes3d';
import type * as nicchip3dTypes from './nicchip3d';

/** The set that bakes the art, and the palette. */
interface Baking {
  art: artset3dTypes.ArtSet;
  T: Theme;
}

/** A die's floorplan: `bake`'s rectangle `plan` on the die's frame. */
function floorOf(
  art: artset3dTypes.ArtSet,
  bake: ReturnType<artset3dTypes.ArtSet['baker']>,
  plan: geometryTypes.RectLike,
): nicchip3dTypes.DieFloor {
  return (frame, S) => ({ root: art.surface(frame, bake.bake, plan, 1 / S, LV_DIE, FINISH.die).root, z: 3 / S });
}

/**
 * The card in its slot with its 2D face (`card3d`), one model for the case, Build my PC and the gallery: the GPU's face is the shop picture's art
 * (the die with its floorplan), the NPU's its die without the lid (`npuFace`). The NIC has no 2D face: it is built in 3D, part by part, and only its controller's die wears a
 * floorplan (`nicDie`), under the lid. `onFace`: the face, at depth `z` (the machine runs the dies on it). `id`: the NIC's slot id, which the ids of its parts start with.
 */
export function cardModel(
  { art, T }: Baking,
  card: cardtypes.CardSlot & { id?: string | undefined },
): cardtypes.Card3D {
  const { kind, visual, slot, id } = card;
  if (kind === 'nic') {
    const geo = nicGeo(visual, slot),
      b = art.baker(() => nicDie(T, visual, slot)),
      floor = floorOf(art, b, geo.die);
    return card3d(
      card,
      () => {
        throw new Error('a NIC has no 2D face');
      },
      { ...(id === undefined || id === '' ? {} : { id }), floor },
    );
  }
  // (the card has no 2D face: its dies are 3D, each wearing its floorplan under a lid)
  const b = art.baker(() => dieArt(T, card));
  const accel: cardtypes.AccelFloor = (_part, plan) => floorOf(art, b, plan);
  return card3d(
    card,
    () => {
      throw new Error('a card with dies has no 2D face');
    },
    { accel },
  );
}
