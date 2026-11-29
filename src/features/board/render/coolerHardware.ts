/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
import type { Graphics } from 'pixi.js';
import { box, disc, mix, rgrad } from '@/core/render/ink';
import type { Theme } from '@/core/render/theme';

// The metalwork the cooler and the radiator share (docs/render/board.md "Cooler"): the metal tones, a screw and a tube fitting.

/** The brushed-metal ramp the heatsinks use (the VRM sink's tones). */
export const metals = (_T: Theme): { metal: string; hi: string; lo: string } => ({
  metal: '#3b4663',
  hi: '#56628a',
  lo: '#222a41',
});

export function screw(g: Graphics, T: Theme, at: { x: number; y: number; r?: number }): void {
  const { x, y, r = 28 } = at,
    m = metals(T);
  disc(g, x + 4, y + 6, r + 4, { fill: '#000000', fa: 0.25 });
  g.circle(x, y, r)
    .fill(rgrad(m.hi, m.lo, { centre: [0.4, 0.35], radius: 0.75 }))
    .stroke({ width: 4, color: mix(T.line, m.metal, 0.5) });
  g.moveTo(x - r * 0.6, y - r * 0.15)
    .lineTo(x + r * 0.6, y + r * 0.15)
    .stroke({ width: 5, color: '#000000', alpha: 0.5, cap: 'round' });
}

/** A tube fitting: a collar with a lip at its far end. `dir` is the way it points from the part (-1 north, 1 south), `y` where it leaves it. */
export function fitting(g: Graphics, T: Theme, at: { x: number; y: number; dir: -1 | 1 }): void {
  const { x, y, dir } = at,
    m = metals(T),
    y0 = dir < 0 ? y - 60 : y;
  box(g, x - 40, y0, 80, 60, 10, { fill: m.metal, stroke: mix(T.line, m.metal, 0.5), lw: 4 });
  g.rect(x - 46, dir < 0 ? y0 : y0 + 46, 92, 14).fill({ color: m.hi, alpha: 0.9 });
  g.rect(x - 28, y0 + 10, 12, 36).fill({ color: '#ffffff', alpha: 0.1 });
}
