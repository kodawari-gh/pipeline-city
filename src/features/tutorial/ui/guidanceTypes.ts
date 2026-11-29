// The shapes the guidance shares between finding a target and drawing the pointer to it.

import type * as place from '@/core/ui/place';

/** What the pointer is aimed at. `world` is set for a world object (the camera can show it). */
export interface Target {
  rect: place.Rect;
  world: string | null;
  hud?: boolean;
}

/** The pointer's two ends (target `x,y`, card `sx,sy`) as drawn, and when the player last did something. */
export interface PointerState {
  x: number;
  y: number;
  sx: number;
  sy: number;
  shown: boolean;
  idleAt: number;
}
