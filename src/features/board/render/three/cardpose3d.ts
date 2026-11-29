// What the zoom seen over a card does: its cooler fades, its face art or its parts show (card3d.ts).
import type * as threeTypes from 'three';
import { DEVICE_LOD, smooth } from '@/core/render/lod/lod';
import { fadeTree } from '@/core/render/three/artlod';
import type * as cardtypes from './cardtypes3d';

/** What a card's pose drives: the groups that fade, the face art (if it has one) and whether it is a NIC. */
interface Posed {
  kind: cardtypes.CardKind;
  fades: threeTypes.Group;
  art: threeTypes.Object3D | null;
}

export function cardPose({ kind, fades, art }: Posed): Pick<cardtypes.Card3D, 'pose' | 'alsoFade' | 'detail'> {
  const extra: threeTypes.Object3D[] = [];
  const band = DEVICE_LOD[kind].fade,
    fade = [band[0] - 0.06, band[0] + 0.06] as const,
    show = [band[0] + 0.04, band[1]] as const;
  // how far a NIC's detail shows (0 to 1): its parts can be pointed at only then
  let lay = 0;
  return {
    detail: () => lay,
    alsoFade: (o) => {
      extra.push(o);
      return () => {
        const i = extra.indexOf(o);
        if (i !== -1) {
          extra.splice(i, 1);
        }
      };
    },
    pose: (zoom) => {
      const a = 1 - smooth(fade[0], fade[1], zoom),
        s = smooth(show[0], show[1], zoom);
      fadeTree(fades, a);
      for (const o of extra) {
        fadeTree(o, a);
      }
      if (art) {
        art.visible = s > 0.02;
      }
      if (kind === 'nic') {
        lay = s;
      }
    },
  };
}
