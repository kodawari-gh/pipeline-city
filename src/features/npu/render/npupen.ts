import type { Graphics } from 'pixi.js';
import type { Rect } from '../../cpu/render/core/cpuplan';
import type * as blockart from '../../cpu/render/die/blockart';
import type { Theme } from '@/core/render/theme';

// What a symbol of the AI card's die is drawn with (npusymbols.ts), and the marks they share.

/** One symbol being drawn: the Graphics, the theme, the area of the block, the array and card memory sizes, and the CPU die's drawing tools. */
export interface NpuPen {
  g: Graphics;
  T: Theme;
  a: Rect;
  grid: number;
  memBytes: number;
  put: blockart.Put;
  kit: ReturnType<typeof blockart.glyphKit>;
}

/** A label whose left end is at `x`. */
export const lab = ({ put }: NpuPen, t: string, { x, y, size }: { x: number; y: number; size: number }): void => {
  put(t, x + (t.length * size * 0.6) / 2, y, size);
};

export const outline = ({ g, kit }: NpuPen, r: Rect): void => {
  g.roundRect(r.x, r.y, r.w, r.h, 1.5).stroke({ width: 1, color: kit.line, alpha: 0.85 });
};

/** A filled rectangle of the kit. */
export const box = ({ kit }: NpuPen, r: Rect, fill: string): void => {
  kit.rect(r.x, r.y, r.w, r.h, fill);
};

/** A row of cells in the soft colour, without an edge. */
export const softCells = ({ g, kit }: NpuPen, cells: readonly Rect[]): void => {
  for (const r of cells) {
    // oxlint-disable-next-line unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill
    g.rect(r.x, r.y, r.w, r.h).fill({ color: kit.soft });
  }
};

/** A stub with a head at its end, pointing east when it is level and south when it is not. */
export const arrow = ({ g, kit }: NpuPen, [x0, y0]: [number, number], [x1, y1]: [number, number]): void => {
  kit.stub(x0, y0, x1, y1);
  const head =
    y0 === y1 ? [x1, y1, x1 - 3.5, y1 - 2.2, x1 - 3.5, y1 + 2.2] : [x1, y1, x1 - 2.2, y1 - 3.5, x1 + 2.2, y1 - 3.5];
  // oxlint-disable-next-line unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill
  g.poly(head).fill({ color: kit.line });
};
