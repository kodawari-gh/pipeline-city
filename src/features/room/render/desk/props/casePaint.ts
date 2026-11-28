import type { Graphics } from 'pixi.js';
import type { Theme } from '@/core/render/theme';

/** `wall` is the sheet metal, `cav` the dark behind the board. */
export interface Tones {
  wall: string;
  cav: string;
  edge: string;
}

/** What a part of the case draws with: the graphics, the theme and the case's tones. */
export interface CasePaint extends Tones {
  g: Graphics;
  T: Theme;
}
