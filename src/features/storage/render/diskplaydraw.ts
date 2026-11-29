/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
// What the running step of a drive command lights up in the cutaway: the blocks that work, the die cell, the queue lane, and on a hard disk the sector
// marker and the head's line. `diskplay.ts` calls `drawAct` once a frame.

import type { Graphics } from 'pixi.js';
import { mix } from '@/core/render/ink';
import { cellRects } from '../../cpu/render/die/dieart';
import type { Theme } from '@/core/render/theme';
import type { DiskPlan } from './diskfloor';
import { armTip, queueLanes } from './diskplan';
import { dieOf, platterTarget, turnLeft } from './diskscript';
import type { Script, StepKind } from './steps';

const TAU = Math.PI * 2;

/** The step on show: the drive's plan, the script and the time into it, how far through the step (0..1), and the colour of its data. */
export interface Act {
  T: Theme;
  plan: DiskPlan;
  script: Script;
  t: number;
  step: StepKind;
  p: number;
  color: string;
}

/** The blocks that work: they glow in the drive's accent colour. */
export function drawBlockGlow(
  g: Graphics,
  plan: DiskPlan,
  { blocks, accent, pulse }: { blocks: readonly string[]; accent: string; pulse: number },
): void {
  for (const id of blocks) {
    const b = plan.blocks.find((x) => x.id === id);
    if (!b) {
      continue;
    }
    g.roundRect(b.rect.x, b.rect.y, b.rect.w, b.rect.h, 3)
      .fill({ color: accent, alpha: 0.1 + 0.14 * pulse })
      .stroke({ width: Math.max(1.5, plan.h * 0.006), color: accent, alpha: 0.5 + 0.4 * pulse });
  }
}

/** The die cell of the command: it fills while the die senses or programs it, and stays lit while the data is on its way. */
function dieCell(g: Graphics, { T, plan, script, step, p, color }: Act): void {
  const { die, k } = dieOf(plan, script.cell),
    b = plan.blocks.find((x) => x.id === `nand${die}`);
  const r = b && cellRects(b)[k];
  if (!r) {
    return;
  }
  const width = Math.max(1, plan.h * 0.004);
  if (step === 'cmd' || step === 'lookup' || step === 'send') {
    g.roundRect(r.x - 1, r.y - 1, r.w + 2, r.h + 2, 2).stroke({ width, color, alpha: 0.35 });
    return;
  }
  const during = step === 'array';
  g.roundRect(r.x, r.y, r.w, r.h, 1.5).fill({ color: mix(T.die, color, 0.25), alpha: 0.9 });
  g.roundRect(r.x, r.y, Math.max(1, r.w * (during ? p : 1)), r.h, 1.5).fill({ color, alpha: during ? 0.95 : 0.55 });
  g.roundRect(r.x - 1, r.y - 1, r.w + 2, r.h + 2, 2).stroke({ width, color: T.ink, alpha: during ? 0.9 : 0.4 });
}

/** The NVMe's queue: the lane the command sits in lights while it is taken. */
function queueLane(g: Graphics, { T, plan, script, step }: Act): void {
  const q = plan.blocks.find((x) => x.kind === 'queue');
  if (!q || step !== 'cmd') {
    return;
  }
  const rects = cellRects(q),
    { lanes } = queueLanes(script.cmd.queued + 1, 8),
    r = rects[script.cmd.seq % Math.max(1, Math.min(lanes, rects.length))];
  if (r) {
    g.roundRect(r.x, r.y, r.w, r.h, 1.5).fill({ color: T.st, alpha: 0.95 });
  }
}

/** The command's sector on its ring: the radii and angles of the cell, the ring's width, and where the head's tip is. */
interface Sector {
  cx: number;
  cy: number;
  ring: number;
  r0: number;
  r1: number;
  a0: number;
  a1: number;
  tip: { x: number; y: number };
}

/* oxlint-disable typescript/no-non-null-assertion -- a target exists only on a platter plan, and a platter plan has an arm */
function sectorOf({ plan, script }: Act): Sector | null {
  const tg = platterTarget(plan, script);
  if (!tg) {
    return null;
  }
  const pl = plan.platter!;
  const ring = (pl.R * 0.86) / pl.tracks,
    r1 = pl.R * 0.97 - tg.track * ring;
  return {
    cx: pl.cx,
    cy: pl.cy,
    ring,
    r0: r1 - ring * 0.9,
    r1,
    a0: (tg.sector / pl.sectors) * TAU - Math.PI / 2,
    a1: ((tg.sector + 1) / pl.sectors) * TAU - Math.PI / 2 - 0.02,
    tip: armTip(plan.arm!, pl, pl.R * 0.97 - tg.track * ring - ring * 0.45),
  };
}
/* oxlint-enable typescript/no-non-null-assertion */

/** The outline of the first `fill` (0..1) of the cell. */
function cellPoly({ cx, cy, r0, r1, a0, a1 }: Sector, fill: number): number[] {
  const pts: number[] = [],
    to = a0 + (a1 - a0) * fill;
  for (let k = 0; k <= 4; k++) {
    const an = a0 + ((to - a0) * k) / 4;
    pts.push(cx + Math.cos(an) * r1, cy + Math.sin(an) * r1);
  }
  for (let k = 4; k >= 0; k--) {
    const an = a0 + ((to - a0) * k) / 4;
    pts.push(cx + Math.cos(an) * r0, cy + Math.sin(an) * r0);
  }
  return pts;
}

/** The marker starts under the head and runs round to the sector, a part of the turn the sector still has to make. */
function sweep(g: Graphics, { T, script, t }: Act, s: Sector): void {
  const { cx, cy, ring } = s;
  const headAng = Math.atan2(s.tip.y - cy, s.tip.x - cx);
  const delta = ((((s.a0 + s.a1) / 2 - headAng) % TAU) + TAU) % TAU,
    cur = headAng + delta * (1 - turnLeft(script, t));
  const rm = (s.r0 + s.r1) / 2;
  for (let j = 0; j < 8; j++) {
    const an = cur - j * 0.05;
    g.moveTo(cx + Math.cos(an) * (rm - ring * 0.5), cy + Math.sin(an) * (rm - ring * 0.5))
      .lineTo(cx + Math.cos(an) * (rm + ring * 0.5), cy + Math.sin(an) * (rm + ring * 0.5))
      .stroke({ width: Math.max(1.5, ring * 0.35), color: T.ink, alpha: 0.9 - j * 0.11 });
  }
}

/** The head reads or writes: the cell fills and the head's line runs to it. */
function reach(g: Graphics, { T, plan, p, color }: Act, s: Sector): void {
  g.poly(cellPoly(s, 1)).fill({ color: mix(T.die, color, 0.25), alpha: 0.9 });
  g.poly(cellPoly(s, Math.max(0.05, p))).fill({ color, alpha: 0.95 });
  const mid = (s.a0 + s.a1) / 2,
    rm = (s.r0 + s.r1) / 2;
  g.moveTo(s.tip.x, s.tip.y)
    .lineTo(s.cx + Math.cos(mid) * rm, s.cy + Math.sin(mid) * rm)
    .stroke({ width: Math.max(1, plan.h * 0.005), color, alpha: 0.85 });
}

/** The hard disk: the sector marker sweeps the ring until it is under the head, then the head's line runs to the cell and it fills as it is read or written. */
function platter(g: Graphics, act: Act): void {
  const s = sectorOf(act);
  if (!s) {
    return;
  }
  const { plan, step, color } = act;
  const outline = (alpha: number): void => {
    g.poly(cellPoly(s, 1)).stroke({ width: Math.max(1, plan.h * 0.004), color, alpha });
  };
  if (step === 'rotate') {
    sweep(g, act, s);
    outline(0.5);
  } else if (step === 'media') {
    reach(g, act, s);
  } else if (step === 'return' || step === 'cmd' || step === 'lookup') {
    outline(step === 'return' ? 0.55 : 0.3);
  }
}

/** Draws the part of the drive the step works on: the sector of a hard disk, or the die cell and queue lane of a flash drive. */
export function drawAct(g: Graphics, act: Act): void {
  if (act.plan.platter && act.plan.arm) {
    platter(g, act);
    return;
  }
  dieCell(g, act);
  queueLane(g, act);
}
