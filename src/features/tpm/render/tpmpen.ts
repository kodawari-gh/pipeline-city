/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
// What the secure module's symbols are drawn with (`tpmglyph.ts`, `tpmglyphengines.ts`): the CPU die's tools (`glyphKit`), the few shapes every
// symbol repeats and the padlock.
import type { Graphics } from 'pixi.js';
import type { Theme } from '@/core/render/theme';
import type { Rect } from '../../cpu/render/core/cpuplan';
import * as blockart from '../../cpu/render/die/blockart';
import type { TpmOpt } from './tpmgeom';

/** How a symbol is painted: the theme, the accent of its block, the label writer and the plan input's measures. */
export interface TpmStyle {
  T: Theme;
  color: string;
  put: blockart.Put;
  opt: TpmOpt;
}

/** One symbol being drawn: where, with which tools. */
export interface TpmPen extends TpmStyle {
  g: Graphics;
  a: Rect;
  kit: ReturnType<typeof blockart.glyphKit>;
  /** A label that starts at `at.x`. */
  lab: (text: string, at: { x: number; y: number }, size?: number) => void;
  /** A label in the middle of `r`. */
  mid: (r: Rect, text: string, size: number) => void;
  outline: (r: Rect) => void;
  /** A filled rectangle, soft unless told otherwise. */
  tile: (r: Rect, fill?: string) => void;
  /** A filled rectangle with its outline. */
  panel: (r: Rect, fill?: string) => void;
  /** A lane of signal cells. */
  lane: (r: Rect, cells: Rect[]) => void;
  /** A level stub with a head at `x1`. */
  arrow: (x0: number, y: number, x1: number) => void;
  dot: (x: number, y: number) => void;
}

/** The pen for a symbol in area `a`, drawing into `g`. */
export function tpmPen(g: Graphics, a: Rect, style: TpmStyle): TpmPen {
  const kit = blockart.glyphKit(g, style);
  const { soft, line, rect, stub } = kit;
  const outline = (r: Rect) => {
    g.roundRect(r.x, r.y, r.w, r.h, 1.5).stroke({ width: 1, color: line, alpha: 0.85 });
  };
  const tile = (r: Rect, fill = soft) => {
    rect(r.x, r.y, r.w, r.h, fill);
  };
  return {
    ...style,
    g,
    a,
    kit,
    lab: (text, at, size = 7.5) => {
      style.put(text, at.x + (text.length * size * 0.6) / 2, at.y, size);
    },
    mid: (r, text, size) => {
      style.put(text, r.x + r.w / 2, r.y + r.h / 2, size);
    },
    outline,
    tile,
    panel: (r, fill) => {
      tile(r, fill);
      outline(r);
    },
    lane: (r, cells) => {
      tile(r);
      for (const c of cells) {
        g.rect(c.x, c.y, c.w, c.h).fill({ color: soft });
      }
      outline(r);
    },
    arrow: (x0, y, x1) => {
      stub(x0, y, x1, y);
      g.poly([x1, y, x1 - 4, y - 2.5, x1 - 4, y + 2.5]).fill({ color: line });
    },
    dot: (x, y) => {
      g.circle(x, y, 1.7).fill({ color: line });
    },
  };
}

/** A padlock, closed or open, centred at (cx, cy) with a body `s` wide. */
export function padlock(
  g: Graphics,
  { cx, cy, s }: { cx: number; cy: number; s: number },
  { closed, color, fill }: { closed: boolean; color: string; fill: string },
): void {
  const bw = s,
    bh = s * 0.72,
    by = cy - bh * 0.1;
  g.roundRect(cx - bw / 2, by, bw, bh, 3)
    .fill({ color: fill })
    .stroke({ width: 1.6, color });
  g.circle(cx, by + bh * 0.42, s * 0.09).fill({ color });
  const sr = s * 0.3;
  // an open shackle's free leg stops above the body
  g.moveTo(cx - sr, by)
    .lineTo(cx - sr, by - sr * 0.8)
    .arc(cx, by - sr * 0.8, sr, Math.PI, 0)
    .lineTo(cx + sr, closed ? by : by - sr * 1.1)
    .stroke({ width: 2.2, color });
}
