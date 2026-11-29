// What every step of the board drawing (boardArt.ts) works with.

import { Container, Graphics } from 'pixi.js';
import { label, mix } from '@/core/render/ink';
import * as theme from '@/core/render/theme';
import type { Ctx } from './boardParts';
import * as layout from './layout/layout';
import { skinOf } from './skins';

export interface Scene extends Ctx {
  /** The layout of the tier: the caller sets it (`setLayoutTier`) before the scene is built. */
  geo: typeof layout.GEO;
  skin: ReturnType<typeof skinOf>;
  /** The board's bottom edge. */
  south: number;
}

/** The board palette of a tier: the theme's, mixed from the skin's solder mask, with the skin's silkscreen ink (skins.ts). */
function boardPalette(T: theme.Theme, tier: number): theme.Palette {
  const skin = skinOf(tier),
    [mask] = skin.mask,
    [silk] = skin.silk,
    P = theme.makePalette(T, mask);
  P.silk = silk;
  P.silkHi = mix(silk, '#ffffff', 0.35);
  return P;
}

/** A fresh scene: an empty drawing and an empty label layer. */
export function newScene(T: theme.Theme, tier: number, solid: Ctx['solid']): Scene {
  return {
    g: new Graphics(),
    labels: new Container(),
    T,
    P: boardPalette(T, tier),
    tier,
    ...(solid ? { solid } : {}),
    geo: layout.GEO,
    skin: skinOf(tier),
    south: layout.BD.y + layout.BD.h,
  };
}

/** A silkscreen line: size `s`, alpha `a`. */
export function silkText(
  { labels, P }: Scene,
  text: string,
  { x, y, s = 38, a = 1 }: { x: number; y: number; s?: number; a?: number },
): void {
  labels.addChild(label(text, x, y, s, P.silk, { a }));
}
