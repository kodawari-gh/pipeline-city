// The 2D floorplans the dies of a GPU or an AI card wear (cardmodel3d.ts).
import { Container, Graphics } from 'pixi.js';
import { cardOrigin } from '@/core/render/accelart';
import type { Theme } from '@/core/render/theme';
import { gpuFar, gpuNear } from '@/features/gpu/render/gpuart';
import { gpuPlan } from '@/features/gpu/render/gpulayout';
import { npuFar, npuNear } from '@/features/npu/render/npuart';
import { npuGeo } from '@/features/npu/render/npulayout';
import type * as cardtypes from './cardtypes3d';

/**
 * The two dies' floorplans of a GPU or an AI card, drawn in board space (the live layer's space): the main die and the card memory's, side by side with the gap between them. The 3D card bakes each die's
 * rectangle onto its package (`accelparts3d.ts`); the live layer draws over them (`Chips3D`).
 */
export function dieArt(T: Theme, { kind, visual, slot }: cardtypes.CardSlot): Container {
  const root = new Container(),
    die = new Container(),
    plate = new Graphics(),
    o = cardOrigin(slot, visual);
  if (kind === 'gpu') {
    const p = gpuPlan(visual),
      near = gpuNear(T, p.die);
    die.position.set(o.x + p.origin.x, o.y + p.origin.y);
    gpuFar(plate, T, p.die);
    die.addChild(plate, near.root);
  } else {
    const geo = npuGeo(visual);
    die.position.set(o.x + geo.origin.x, o.y + geo.origin.y);
    npuFar(plate, T, geo.plan);
    die.addChild(plate, npuNear(T, geo.plan).root);
  }
  root.addChild(die);
  return root;
}
