// What the board model's parts share as boardmodel3d.ts builds it.
import { Group } from 'three';
import type * as threeTypes from 'three';
import { mat } from '@/core/render/three/materials';
import type { Theme } from '@/core/render/theme';
import { buildBoard } from '../../boardArt';
import type { Solid } from '../../boardParts';
import { hexNum, skinOf } from '../../skins';
import type * as artset3dTypes from '../artset3d';
import type * as fans3dTypes from '../fans3d';
import type * as parts3dTypes from '../parts3d';

export interface BoardCtx {
  art: artset3dTypes.ArtSet;
  T: Theme;
  tier: number;
  /** The board's root, and the group of its small parts. */
  g: Group;
  small: Group;
  sk: ReturnType<typeof skinOf>;
  /** The solids the drawing reports. */
  solids: Solid[];
  sockets: Map<string, threeTypes.Object3D>;
  lights: fans3dTypes.Spin[];
  /** The slots with a part in. */
  filled: ReadonlySet<string>;
  slot: threeTypes.MeshStandardMaterial;
  socket: threeTypes.MeshStandardMaterial;
  chip: threeTypes.MeshStandardMaterial;
  /** The drawing, and its far picture for the coarsest level. */
  draw: ReturnType<artset3dTypes.ArtSet['baker']>;
  far: ReturnType<artset3dTypes.ArtSet['baker']>;
  /** Stands a piece up off the board with its drawing on top. */
  up: parts3dTypes.Raise;
}

export type BoardInput = Pick<BoardCtx, 'art' | 'T' | 'tier' | 'filled'>;

export function boardCtx({ art, T, tier, filled }: BoardInput): BoardCtx {
  const g = new Group(),
    small = new Group(),
    sk = skinOf(tier),
    solids: Solid[] = [],
    sockets = new Map<string, threeTypes.Object3D>(),
    lights: fans3dTypes.Spin[] = [];
  const slot = mat(hexNum(sk.slot), { roughness: 0.5 }),
    socket = mat(0x1d_1e_22, { roughness: 0.5 }),
    chip = mat(0x13_15_18, { roughness: 0.5 });
  // the drawing, and its far picture for the coarsest level (each lane a wider band: a thin trace would be lost); the drawers report the solids
  const draw = art.baker(
      () =>
        buildBoard(T, tier, {
          solid: (x) => {
            solids.push(x);
          },
        }).root,
    ),
    far = art.baker(() => buildBoard(T, tier, { far: true }).root);
  const up = art.raise(draw);
  return { art, T, tier, g, small, sk, solids, sockets, lights, filled, slot, socket, chip, draw, far, up };
}
