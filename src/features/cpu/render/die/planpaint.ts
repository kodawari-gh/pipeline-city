// The painter of a die plan, shared by the CPU die, the GPU card and the other boards: the far view (frames and blocks) and the near view (traces, cell arrays,
// symbols and names), drawn by a `PlanStyle`. `dieart.ts` re-exports it.
/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */

import { Container, Graphics } from 'pixi.js';
import { dashed, label, mix } from '@/core/render/ink';
import type { Theme } from '@/core/render/theme';
import type * as cpuplan from '../core/cpuplan';
import type { GlyphPen, Put } from './blockkit';
import { isTall } from './glyphgeom';
import * as plangeom from './plangeom';

type PlanBlock = plangeom.PlanBlock;
type PlanLink = plangeom.PlanLink;

/** How a kind of plan is drawn: its colours, which blocks are frames, which show a symbol instead of cells (the CPU die and the GPU card each give theirs). */
export interface PlanStyle<B extends PlanBlock, L extends PlanLink> {
  color: (T: Theme, b: B) => string;
  linkColor: (T: Theme, l: L) => string;
  /** Links drawn dashed (an event, not a stream). */
  dashed?: (l: L) => boolean;
  /** A frame (a pipeline stage, an SM): drawn behind its children, with a title. */
  frame: (b: B) => boolean;
  /** The area of the block's symbol, or null when it shows cells. */
  symbol: (b: B) => cpuplan.Rect | null;
  /** Draw the symbol of `b` into `g`: the theme, the area, the accent and the label writer are in `to`. */
  draw: (g: Graphics, b: B, to: GlyphPen) => void;
  cells: (b: B) => cpuplan.Rect[];
  /** The scale of the names and the second lines (1: the die's sizes). A plan read from further off, as the router's over its front, has larger names. */
  text?: number;
}

const tint = (T: Theme, c: string, t: number) => mix(T.die, c, t);

/** The frames, then the blocks over them, each tinted in its colour with a rim line: the part of the far view the CPU die and the GPU card share. */
export function planFar<B extends PlanBlock, L extends PlanLink>(
  g: Graphics,
  T: Theme,
  { blocks, style }: { blocks: readonly B[]; style: PlanStyle<B, L> },
): void {
  for (const b of blocks.filter((x) => style.frame(x))) {
    const r = b.rect;
    g.roundRect(r.x, r.y, r.w, r.h, 5)
      .fill({ color: mix(T.die, T.ink, 0.08) })
      .stroke({ width: 1.2, color: T.line });
  }
  for (const b of blocks.filter((x) => !style.frame(x))) {
    const r = b.rect,
      c = style.color(T, b);
    g.roundRect(r.x, r.y, r.w, r.h, 3)
      .fill({ color: tint(T, c, 0.1) })
      .stroke({ width: 1.6, color: c });
  }
}

export interface DieArt {
  root: Container;
  /** Trace bundles, solder pads (shown from about zoom 0.7). */
  wires: Container;
  /** Cell arrays (from about zoom 0.8). */
  cells: Container;
  /** Block names (they fade by their own size on screen). */
  names: Container;
  /** The second line of a block (from about zoom 1.2). */
  subs: Container;
}

/** The theme and the style one near view is drawn with. */
interface Pen<B extends PlanBlock, L extends PlanLink> {
  T: Theme;
  style: PlanStyle<B, L>;
}

/** Where the names go: the two layers of text, the theme and the text scale. */
interface Lettering {
  names: Container;
  subs: Container;
  T: Theme;
  k: number;
}

/** One trace as a path. */
function tracePath(g: Graphics, line: cpuplan.Pt[]): void {
  for (const [i, p] of line.entries()) {
    if (i === 0) {
      g.moveTo(p[0], p[1]);
    } else {
      g.lineTo(p[0], p[1]);
    }
  }
}

/** The traces of every link, then a solder pad at both ends of each. */
function drawWires<B extends PlanBlock, L extends PlanLink>(g: Graphics, links: readonly L[], pen: Pen<B, L>): void {
  const { T, style } = pen;
  for (const l of links) {
    const c = style.linkColor(T, l);
    for (const line of plangeom.laneLines(l)) {
      if (style.dashed?.(l) === true) {
        dashed(g, line, { dash: 7, gap: 4 });
      } else {
        tracePath(g, line);
      }
      g.stroke({ width: 1.3, color: c, alpha: 0.85, join: 'round' });
    }
  }
  for (const l of links) {
    const c = style.linkColor(T, l);
    for (const p of [l.pts[0], l.pts.at(-1)]) {
      if (p) {
        g.rect(p[0] - 2.5, p[1] - 2.5, 5, 5).fill({ color: c });
      }
    }
  }
}

/** A block's symbol (its words go to `subs`), or else its cell array. */
function drawBody<B extends PlanBlock, L extends PlanLink>(
  to: { g: Graphics; subs: Container },
  b: B,
  { T, style }: Pen<B, L>,
): void {
  const c = style.color(T, b);
  const area = style.symbol(b);
  if (area) {
    // oxlint-disable-next-line max-params -- implements blockart.Put, the positional label callback that every die symbol calls
    const put: Put = (text, x, y, size) => {
      to.subs.addChild(label(text, x, y, size, T.ink, { anchor: [0.5, 0.5], a: 0.85 }));
    };
    style.draw(to.g, b, { T, area, color: c, put });
    return;
  }
  for (const r of style.cells(b)) {
    to.g.roundRect(r.x, r.y, r.w, r.h, 1.5);
  }
  if (b.grid) {
    to.g.fill({ color: mix(T.die, c, 0.38) });
  }
}

/** The title of a frame, its second line beside it. */
function frameName(b: PlanBlock, { names, T, k }: Lettering): void {
  names.addChild(label(b.label, b.rect.x + 8, b.rect.y + 12 * k, 11 * k, T.mute, { weight: '600', a: 0.9 }));
  if (b.sub !== undefined && b.sub !== '') {
    names.addChild(
      label(b.sub, b.rect.x + 8 + b.label.length * 8 * k + 10, b.rect.y + 12 * k, 9 * k, T.mute, { a: 0.8 }),
    );
  }
}

/** Where a tall block's turned name sits: left of its cells, else at a latch's right edge, else in the middle. */
function tallNameX(b: PlanBlock): number {
  const r = b.rect;
  if (b.grid) {
    return r.x + 11;
  }
  return b.kind === 'latch' ? r.x + r.w - 7 : r.x + r.w / 2 + 4;
}

/** A tall block's name, turned to read bottom up. */
function tallName(b: PlanBlock, { names, T, k }: Lettering): void {
  const r = b.rect;
  const t = label(b.label, tallNameX(b), r.y + r.h / 2, Math.min(13 * k, Math.max(8 * k, r.w * 0.45)), T.ink, {
    weight: '700',
    anchor: [0.5, 0.5],
  });
  t.rotation = -Math.PI / 2;
  names.addChild(t);
}

/** A block's name in its top left corner and, where there is room, the second line under it. */
function flatName(b: PlanBlock, { names, subs, T, k }: Lettering): void {
  const r = b.rect;
  const fs = Math.max(8 * k, Math.min(14 * k, (r.w - 14) / (b.label.length * 0.66), r.h * 0.45));
  if (r.h >= 20 && r.w >= 40) {
    names.addChild(label(b.label, r.x + 7, r.y + 6 + fs / 2, fs, T.ink, { weight: '700' }));
  }
  // (a larger second line is fitted to the block: the die's own 9 is not)
  if (b.sub !== undefined && b.sub !== '' && r.h >= 44 && r.w >= 100) {
    const size = k === 1 ? 9 : Math.min(9 * k, (r.w - 14) / (b.sub.length * 0.56));
    subs.addChild(label(b.sub, r.x + 7, r.y + 9 + fs + 6, size, T.mute, { a: 0.95 }));
  }
}

function drawName(b: PlanBlock, to: Lettering, frame: boolean): void {
  if (frame) {
    frameName(b, to);
  } else if (isTall(b)) {
    tallName(b, to);
  } else {
    flatName(b, to);
  }
}

/** Traces, cell arrays, symbols and names of a plan, drawn by `style`. */
export function planNear<B extends PlanBlock, L extends PlanLink>(
  T: Theme,
  plan: { blocks: readonly B[]; links: readonly L[] },
  style: PlanStyle<B, L>,
): DieArt {
  const root = new Container(),
    wires = new Container(),
    cells = new Container(),
    names = new Container(),
    subs = new Container();
  root.addChild(wires, cells, names, subs);
  const pen: Pen<B, L> = { T, style };
  const lettering: Lettering = { names, subs, T, k: style.text ?? 1 };
  const wg = new Graphics();
  wires.addChild(wg);
  drawWires(wg, plan.links, pen);
  const cg = new Graphics();
  cells.addChild(cg);
  for (const b of plan.blocks) {
    drawBody({ g: cg, subs }, b, pen);
    drawName(b, lettering, style.frame(b));
  }
  return { root, wires, cells, names, subs };
}
