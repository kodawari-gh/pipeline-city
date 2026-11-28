import type { Theme } from '@/core/render/theme';
import type { Rect } from '../../../board/render/layout/layout';
import type { CardView } from './state';

// The shapes the card modules and their callers pass around.

/** A route's hops, as the board's live layer lights the card's copper from them (`board/three/accelbus.ts`). */
export type TrafficHops = readonly { link: { from: string; to: string }; reverse: boolean }[];

interface LitCell {
  rect: Rect;
  color: string;
  a: number;
}

/** What one pass over the symbols of a card collects: the cells to paint lit, and the texts shown. */
export interface Pass {
  T: Theme;
  c: CardView;
  lit: LitCell[];
  /** The blocks that show a text in this pass. */
  used: Set<string>;
}
