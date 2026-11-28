// The shapes the parts of a core tile's wash share (diewash.ts, diewashpipe.ts, diewashkit.ts).
import type { Container, Graphics } from 'pixi.js';
import type { LodRect } from '@/core/render/lod/lod';
import type { Theme } from '@/core/render/theme';

/** The layers of one tile's wash and of its tags. */
export interface Wash {
  box: Container;
  g: Graphics;
  texts: Container;
  tag: Container;
  badge: Graphics;
  tagTexts: Container;
  ring: Graphics;
}

/** The measures the parts of one tile's wash share. */
export interface Frame {
  T: Theme;
  q: LodRect;
  inset: number;
  /** Size of the bed. */
  pw: number;
  ph: number;
  rad: number;
  /** Left edge and width of the pipeline. */
  tx: number;
  tw: number;
}

export interface Label {
  text: string;
  x: number;
  y: number;
  anchor: [number, number];
  size: number;
  color: string;
  spacing?: number;
  weight?: '600' | '700';
}
