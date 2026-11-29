/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
// The data over a drive's cutaway (the floor is `diskart.ts`), from the cells of `diskplan.ts`: the capacity map (one cell per block group) and, deeper,
// the cells inside the NAND dies or on the platter, with the head arm and the queue lanes.

import type { Graphics } from 'pixi.js';
import { mix } from '@/core/render/ink';
import type { Theme } from '@/core/render/theme';
import { cellRects } from '../../cpu/render/die/dieart';
import { accentOf } from './diskart';
import type { DiskPlan } from './diskfloor';
import * as planCells from './diskplan';
import type { DriveKind } from './drives';

/** What the data layers need besides the cells. */
export interface DataCtx {
  /** Colour slot of the owner of each dataset file id (see `ownerSlot`). */
  owners: ReadonlyMap<number, number>;
  /** Data shows dimmed (the drive is not mounted). */
  dim: boolean;
  /** The drive burnt: every dataset is lost. */
  burnt: boolean;
}

/** A drive to draw the data of: its plan and the cells on it. */
export interface DataScene {
  kind: DriveKind;
  plan: DiskPlan;
  cells: readonly planCells.Cell[];
  data: DataCtx;
}

/** The live state the architecture layer shows beside the cells. */
export interface ArchLive {
  /** The block the head rests on and a smoothed track (the arm eases to it). */
  headLba: number;
  totalBlocks: number;
  track: number;
  /** Requests waiting at the drive and its queue depth. */
  queued: number;
  depth: number;
  busy: boolean;
}

type ArchScene = DataScene & { live: ArchLive };

const SYSTEM_COLOR: Partial<Record<planCells.Cell['kind'], 'alu' | 'st' | 'mul' | 'mute'>> = {
  os: 'alu',
  spool: 'st',
  program: 'mul',
  meta: 'mute',
};

/** The colour of the data of a file: the system's files by their kind, a dataset by the colour slot of its owner. */
export function fileColor(T: Theme, kind: planCells.Cell['kind'], slot: number): string {
  const key = SYSTEM_COLOR[kind];
  // oxlint-disable-next-line typescript/no-non-null-assertion -- `ownerSlot` gives a slot below the four colours
  return key ? T[key] : [T.ld, T.br, mix(T.ld, T.bad, 0.5), mix(T.alu, T.mul, 0.5)][slot]!;
}

/** The colour of a cell, and how strongly it shows. */
function cellStyle(T: Theme, c: planCells.Cell, x: DataCtx): { color: string; a: number } {
  const dimK = x.dim ? 0.4 : 1;
  if (c.kind === 'free') {
    return { color: mix(T.die, T.ink, 0.1), a: 0.7 };
  }
  if (c.kind === 'bad') {
    return { color: T.bad, a: 0.95 };
  }
  const lost = c.kind === 'lost' || (x.burnt && c.kind === 'dataset');
  if (lost) {
    return { color: mix(T.bad, T.bg, 0.5), a: 0.95 * dimK };
  }
  return { color: fileColor(T, c.kind, x.owners.get(c.file) ?? 0), a: (0.3 + 0.7 * c.fill) * dimK };
}

/** Wear as a red shade over a cell (flash only; a fresh cell has none). */
const wearShade = (c: planCells.Cell): number => (c.kind === 'bad' ? 0 : Math.min(0.5, (c.wear / 100) * 0.5));

/** The outline of one platter cell: the band from radius `r0` to `r1` between the angles `a0` and `a1`. */
function sectorPoly(
  { cx, cy }: { cx: number; cy: number },
  { r0, r1, a0, a1 }: { r0: number; r1: number; a0: number; a1: number },
): number[] {
  const pts: number[] = [];
  for (let k = 0; k <= 3; k++) {
    const a = a0 + ((a1 - a0) * k) / 3;
    pts.push(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
  }
  for (let k = 3; k >= 0; k--) {
    const a = a0 + ((a1 - a0) * k) / 3;
    pts.push(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
  }
  return pts;
}

/** A hard disk's map: the platter as rings (the first blocks on the outer ring) of sectors, round the hub. */
function platterMap(g: Graphics, T: Theme, { kind, plan, cells, data }: DataScene): void {
  // oxlint-disable-next-line typescript/no-non-null-assertion -- called only for a plan with a platter
  const p = plan.platter!,
    ring = (p.R * 0.86) / p.tracks;
  for (const [i, c] of cells.entries()) {
    const { track, sector } = planCells.platterCell(i, p.sectors);
    const r1 = p.R * 0.97 - track * ring,
      r0 = r1 - ring * 0.9,
      a0 = (sector / p.sectors) * Math.PI * 2 - Math.PI / 2,
      a1 = ((sector + 1) / p.sectors) * Math.PI * 2 - Math.PI / 2 - 0.02;
    const s = cellStyle(T, c, data);
    g.poly(sectorPoly(p, { r0, r1, a0, a1 })).fill({ color: s.color, alpha: s.a });
  }
  g.circle(p.cx, p.cy, p.hub)
    .fill({ color: mix(T.die, T.ink, 0.25) })
    .stroke({ width: Math.max(1, plan.h * 0.006), color: accentOf(T, kind) });
}

/** A flash drive's map: a flat grid over the floor. */
function gridMap(g: Graphics, T: Theme, { plan, cells, data }: DataScene): void {
  const m = plan.h * 0.06,
    w = plan.w - m * 2,
    h = plan.h - m * 2,
    grid = planCells.flatGrid(cells.length, w, h);
  for (const [i, c] of cells.entries()) {
    const s = cellStyle(T, c, data),
      cx = m + (i % grid.cols) * grid.cw,
      cy = m + Math.floor(i / grid.cols) * grid.ch;
    g.roundRect(cx + 1, cy + 1, Math.max(1.5, grid.cw - 2), Math.max(1.5, grid.ch - 2), 1.5).fill({
      color: s.color,
      alpha: s.a,
    });
  }
}

/**
 * The capacity map: one cell per block group over the whole floor. A flash drive gets a flat grid, a hard disk its platter as rings (the first blocks on
 * the outer ring) of sectors.
 */
export function drawMap(g: Graphics, T: Theme, scene: DataScene): void {
  g.clear();
  if (scene.plan.platter) {
    platterMap(g, T, scene);
  } else {
    gridMap(g, T, scene);
  }
}

/** The head arm swung out to a ring. */
interface Swing {
  a: planCells.ArmPivot;
  tip: { x: number; y: number };
  /** The size the arm's parts scale with: the height of the plan. */
  k: number;
  accent: string;
  busy: boolean;
}

/** The voice coil behind the pivot and the tapered arm out to the tip. */
function armBody(g: Graphics, T: Theme, { a, tip, k }: Swing): void {
  const ux = (tip.x - a.px) / a.len,
    uy = (tip.y - a.py) / a.len,
    nx = -uy,
    ny = ux;
  g.poly([
    a.px + nx * k * 0.03 - ux * k * 0.02,
    a.py + ny * k * 0.03 - uy * k * 0.02,
    a.px + nx * k * 0.045 - ux * k * 0.075,
    a.py + ny * k * 0.045 - uy * k * 0.075,
    a.px - nx * k * 0.045 - ux * k * 0.075,
    a.py - ny * k * 0.045 - uy * k * 0.075,
    a.px - nx * k * 0.03 - ux * k * 0.02,
    a.py - ny * k * 0.03 - uy * k * 0.02,
  ])
    .fill({ color: mix(T.ld, '#000000', 0.4) })
    .stroke({ width: 1.5, color: T.ld, alpha: 0.7 });
  g.poly([
    a.px + nx * k * 0.026,
    a.py + ny * k * 0.026,
    tip.x + nx * k * 0.007,
    tip.y + ny * k * 0.007,
    tip.x - nx * k * 0.007,
    tip.y - ny * k * 0.007,
    a.px - nx * k * 0.026,
    a.py - ny * k * 0.026,
  ])
    .fill({ color: mix(T.mute, T.ink, 0.35), alpha: 0.97 })
    .stroke({ width: 1.2, color: mix(T.line, T.ink, 0.3) });
  g.moveTo(a.px, a.py)
    .lineTo(tip.x, tip.y)
    .stroke({ width: Math.max(1, k * 0.006), color: '#ffffff', alpha: 0.2 });
}

/** The arm's two ends: the pivot, and the head slider with a mark on its track's ring (where the head is). */
function armEnds(g: Graphics, T: Theme, { a, tip, k, accent, busy }: Swing): void {
  g.circle(a.px, a.py, k * 0.03)
    .fill({ color: mix(T.die, T.ink, 0.3) })
    .stroke({ width: 1.5, color: accent });
  g.circle(a.px, a.py, k * 0.01).fill({ color: accent });
  g.roundRect(tip.x - k * 0.014, tip.y - k * 0.014, k * 0.028, k * 0.028, 2).fill({
    color: busy ? T.ld : mix(T.ld, T.bg, 0.4),
  });
  g.circle(tip.x, tip.y, k * 0.034).stroke({ width: 1.5, color: T.ld, alpha: busy ? 0.9 : 0.4 });
}

/** The cells inside the NAND dies, wear shaded. */
function dieCells(g: Graphics, T: Theme, { plan, cells, data }: DataScene): void {
  for (const d of plan.dies) {
    // oxlint-disable-next-line typescript/no-non-null-assertion -- every die of a plan has its block
    const b = plan.blocks.find((x) => x.id === d.block)!;
    const rects = cellRects(b);
    for (let k = 0; k < d.slice.count; k++) {
      const c = cells[d.slice.first + k],
        r = rects[k];
      if (!c || !r) {
        continue;
      }
      const s = cellStyle(T, c, data);
      g.roundRect(r.x, r.y, r.w, r.h, 1.5).fill({ color: s.color, alpha: s.a });
      const w = wearShade(c);
      if (w > 0.02) {
        g.roundRect(r.x, r.y, r.w, r.h, 1.5).fill({ color: T.bad, alpha: w });
      }
    }
  }
}

/** The queue lanes, lit for the waiting requests. */
function queueCells(g: Graphics, T: Theme, { plan, live }: ArchScene): void {
  const q = plan.blocks.find((b) => b.kind === 'queue');
  if (!q) {
    return;
  }
  const { lanes, lit } = planCells.queueLanes(live.queued, live.depth),
    rects = cellRects(q);
  for (let k = 0; k < lanes && k < rects.length; k++) {
    // oxlint-disable-next-line typescript/no-non-null-assertion -- the loop stops at `rects.length`
    const r = rects[k]!;
    g.roundRect(r.x, r.y, r.w, r.h, 1.5).fill({
      color: k < lit ? T.st : mix(T.die, T.st, 0.15),
      alpha: k < lit ? 0.95 : 0.8,
    });
  }
}

/** The cells in the NAND dies (wear shaded), or on the platter's arm side: the arm seeking to the block in use; the queue lanes lit for the waiting requests. */
export function drawArch(g: Graphics, T: Theme, scene: ArchScene): void {
  g.clear();
  const { kind, plan, live } = scene;
  const { arm, platter: p } = plan;
  if (arm && p) {
    const ring = (p.R * 0.86) / p.tracks;
    const tip = planCells.armTip(arm, p, p.R * 0.97 - live.track * ring - ring * 0.45);
    const swing: Swing = { a: arm, tip, k: plan.h, accent: accentOf(T, kind), busy: live.busy };
    armBody(g, T, swing);
    armEnds(g, T, swing);
    return;
  }
  dieCells(g, T, scene);
  queueCells(g, T, scene);
}
