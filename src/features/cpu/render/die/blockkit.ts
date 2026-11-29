/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */

// The drawing tools of the die's symbols (docs/DIE.md "Inside the blocks"). `blockart.ts` re-exports them.

import type { Graphics } from 'pixi.js';
import { mix } from '@/core/render/ink';
import type { Theme } from '@/core/render/theme';
import type { Block, Rect } from '../core/cpuplan';

/** Where a text goes: its centre, in die units, and its size. */
// oxlint-disable-next-line eslint/max-params -- the positional label callback (text, centre x and y, size) that every die symbol calls
export type Put = (text: string, x: number, y: number, size: number) => void;

/** A circle in die units: where an adder goes. */
interface Circle {
  cx: number;
  cy: number;
  r: number;
}

/** What a symbol reads of its block. */
export type SymbolBlock = Pick<Block, 'id' | 'kind' | 'label' | 'sub' | 'rect' | 'grid'>;

/** One symbol being drawn: where, for which block, with which tools. */
export interface SymbolDraw {
  g: Graphics;
  b: SymbolBlock;
  a: Rect;
  kit: GlyphKit;
  put: Put;
}

/** What a symbol is drawn with: the theme, its area, the accent of its block and the label writer. */
export interface GlyphPen {
  T: Theme;
  area: Rect;
  color: string;
  put: Put;
}

/** The fields of a 32-bit instruction word, by width in bits (docs/ISA.md). */
export const WORD_FIELDS: readonly { name: string; bits: number }[] = [
  { name: 'op', bits: 7 },
  { name: 'rd', bits: 4 },
  { name: 'rs1', bits: 4 },
  { name: 'rs2', bits: 4 },
  { name: 'imm', bits: 13 },
];
/** The control lines the decoder raises, in the order they are drawn. */
export const CONTROL_LINES: readonly string[] = ['alu', 'mem', 'wr', 'br', 'imm', 'sys'];

/** The tools of `glyphKit`. */
export interface GlyphKit {
  solid: string;
  soft: string;
  line: string;
  // oxlint-disable-next-line eslint/max-params -- Graphics.roundRect's own order (x, y, w, h) and then the fill
  rect: (rx: number, ry: number, rw: number, rh: number, f?: string) => void;
  // oxlint-disable-next-line eslint/max-params -- a line's two ends, in the order of Graphics.moveTo and then lineTo
  stub: (x0: number, y0: number, x1: number, y1: number) => void;
  poly: (pts: number[], f?: string) => void;
  mux: (box: Rect, ins: string[]) => void;
  adder: (at: Circle, ins: string[]) => void;
  word: (box: Rect, names?: boolean) => void;
}

/** The drawing tools of the symbols (rectangles, stubs, polygons, multiplexers, adders, instruction words) in the colours of a block of accent `color`; the GPU card's symbols (gpu/render/glyph) use them too. */
export function glyphKit(g: Graphics, { T, color, put }: Omit<GlyphPen, 'area'>): GlyphKit {
  const solid = mix(T.die, color, 0.42),
    soft = mix(T.die, color, 0.2),
    line = mix(T.die, color, 0.85);
  const rect = rectTool(g, solid);
  // oxlint-disable-next-line eslint/max-params -- implements GlyphKit.stub
  const stub = (x0: number, y0: number, x1: number, y1: number) => {
    g.moveTo(x0, y0).lineTo(x1, y1).stroke({ width: 1.2, color: line });
  };
  const poly = (pts: number[], f = soft) => {
    g.poly(pts).fill({ color: f }).stroke({ width: 1.3, color: line });
  };
  const mux = ({ x, y, w, h }: Rect, ins: string[]) => {
    poly([x, y, x + w, y + h * 0.22, x + w, y + h * 0.78, x, y + h]);
    for (const [k, t] of ins.entries()) {
      const iy = y + h * ((k + 0.5) / ins.length);
      stub(x - 7, iy, x, iy);
      if (t !== '') {
        put(t, x + 3 + t.length * 2, iy, 6);
      }
    }
    stub(x + w, y + h / 2, x + w + 7, y + h / 2);
  };
  const adder = ({ cx, cy, r }: Circle, ins: string[]) => {
    g.circle(cx, cy, r).fill({ color: soft }).stroke({ width: 1.3, color: line });
    g.moveTo(cx - r * 0.5, cy)
      .lineTo(cx + r * 0.5, cy)
      .moveTo(cx, cy - r * 0.5)
      .lineTo(cx, cy + r * 0.5)
      .stroke({ width: 1.3, color: line });
    for (const [k, t] of ins.entries()) {
      const iy = cy + (k - (ins.length - 1) / 2) * r * 1.1;
      stub(cx - r - 7, iy, cx - r * 0.8, iy);
      if (t !== '') {
        put(t, cx - r - 3, iy - 4, 6);
      }
    }
    stub(cx + r, cy, cx + r + 7, cy);
  };
  const word = wordStrip({ rect, solid, soft, put });
  return { solid, soft, line, rect, stub, poly, mux, adder, word };
}

/** The kit's `rect`: a rounded rectangle on `g`, filled `solid` unless told another colour. */
function rectTool(g: Graphics, solid: string): GlyphKit['rect'] {
  // oxlint-disable-next-line eslint/max-params -- implements GlyphKit.rect
  return (rx, ry, rw, rh, f = solid) => {
    g.roundRect(rx, ry, rw, rh, 1.5).fill({ color: f });
  };
}

/** What `wordStrip` draws a word with: the kit's rectangle, its two fill shades and its label writer. */
interface WordTools {
  rect: GlyphKit['rect'];
  solid: string;
  soft: string;
  put: Put;
}

/** A word as its fields in proportion (the kit's `word`). */
function wordStrip({ rect, solid, soft, put }: WordTools): GlyphKit['word'] {
  return ({ x, y, w, h }, names = true) => {
    const total = WORD_FIELDS.reduce((s, f) => s + f.bits, 0);
    let fx = x;
    for (const [k, f] of WORD_FIELDS.entries()) {
      const fw = (w * f.bits) / total;
      rect(fx + 0.6, y, fw - 1.2, h, k % 2 === 1 ? solid : soft);
      if (names && h >= 8 && fw > 12) {
        put(f.name, fx + fw / 2, y + h / 2, Math.min(7, h * 0.7));
      }
      fx += fw;
    }
  };
}

/** The notched trapezoid of an ALU (operands in on the left, the result out on the right), in a box. */
export const aluPoly = ({ x, y, w, h }: Rect): number[] => [
  x,
  y,
  x + w,
  y + h * 0.22,
  x + w,
  y + h * 0.78,
  x,
  y + h,
  x,
  y + h * 0.62,
  x + w * 0.14,
  y + h / 2,
  x,
  y + h * 0.38,
];

/** The program counter: eight hex digits, four bits each (the live digits go over them, `slotsOf`). */
export function pcDigits(g: Graphics, kit: GlyphKit, a: Rect): void {
  const { x, y, w, h } = a,
    gap = 3,
    dw = (w - 7 * gap) / 8,
    dh = Math.min(h, 22);
  for (let k = 0; k < 8; k++) {
    const dx = x + k * (dw + gap);
    kit.rect(dx, y + (h - dh) / 2, dw, dh);
    for (let j = 0; j < 4; j++) {
      g.rect(dx + 1.5 + j * ((dw - 3) / 4), y + (h - dh) / 2 + dh - 3.5, Math.max(1, (dw - 3) / 4 - 1), 2).fill({
        color: kit.line,
      });
    }
  }
}
