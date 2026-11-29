// What the die art of a drive's chips shares (`diskdie.ts`, `disknand.ts`).
import type { Container, Graphics } from 'pixi.js';
import { mix } from '@/core/render/ink';
import type { Theme } from '@/core/render/theme';

export interface DieRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Where a die's art goes: the shapes and the names over them. */
export interface Layers {
  g: Graphics;
  t: Container;
}

export const rc = ([x, y]: [number, number], [w, h]: [number, number]): DieRect => ({ x, y, w, h });

/** The die's silicon with a share `a` of the colour `c`. */
export const tint = (T: Theme, c: string, a: number): string => mix(T.die, c, a);
