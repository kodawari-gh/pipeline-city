// The shapes of a disk's art (pure maths, no Pixi): how the cells lie on a platter or on NAND dies, the queue lanes and the head arm's swing. The data in
// the cells is `diskplan.ts`, which exports these too. Tested in diskplan.test.ts.

import type { DriveKind } from './drives';

/** A grid for `n` cells that fills a `w` by `h` rectangle: the columns and rows, and the cell size. */
export function flatGrid(n: number, w: number, h: number): { cols: number; rows: number; cw: number; ch: number } {
  const ratio = (n * w) / Math.max(1, h);
  const cols = Math.max(1, Math.ceil(Math.sqrt(ratio)));
  const rows = Math.max(1, Math.ceil(n / cols));
  return { cols, rows, cw: w / cols, ch: h / rows };
}

/** The platter of a hard disk: `tracks` rings (the outer one first: the first blocks lie on it) of `sectors` cells each. */
export function platterOf(n: number): { tracks: number; sectors: number } {
  const side = Math.round(Math.sqrt(n / 4));
  const tracks = Math.max(1, Math.min(8, side));
  return { tracks, sectors: Math.ceil(n / tracks) };
}

/** Track and sector of cell `i` on the platter. */
export const platterCell = (i: number, sectors: number): { track: number; sector: number } => ({
  track: Math.floor(i / sectors),
  sector: i % sectors,
});

/** The track the head sits on for block `lba` (the first blocks are on the outer track 0). */
export function headTrack(lba: number, totalBlocks: number, tracks: number): number {
  const under = Math.floor((lba / Math.max(1, totalBlocks)) * tracks);
  return Math.min(tracks - 1, Math.max(0, under));
}

/** The NAND dies of a flash drive: `dies` equal slices of the cells, in order, each with its own grid of `cols` columns. */
export interface DieSlice {
  index: number;
  first: number;
  count: number;
  cols: number;
  rows: number;
  channel: number;
}

export function dieSlices(n: number, dies: number, channels: number): DieSlice[] {
  const per = Math.ceil(n / dies);
  const out: DieSlice[] = [];
  for (let d = 0; d < dies; d++) {
    const first = d * per,
      count = Math.max(0, Math.min(per, n - first));
    const cols = Math.max(1, Math.ceil(Math.sqrt(per / 1.4)));
    out.push({ index: d, first, count, cols, rows: Math.max(1, Math.ceil(per / cols)), channel: d % channels });
  }
  return out;
}

/** What each tier is made of: NAND dies and channels (an HDD has none), the share of its queue the lanes show. */
export const ARCH: Record<DriveKind, { dies: number; channels: number }> = {
  hdd: { dies: 0, channels: 0 },
  'ssd-sata': { dies: 4, channels: 1 },
  'ssd-nvme': { dies: 8, channels: 4 },
};

/** The queue lanes a drive draws: one per slot of its depth up to 8, lit for the requests waiting. */
export function queueLanes(queued: number, depth: number): { lanes: number; lit: number } {
  const lanes = Math.max(1, Math.min(8, depth));
  const waiting = Math.ceil((queued / Math.max(1, depth)) * lanes);
  return { lanes, lit: Math.max(0, Math.min(lanes, waiting)) };
}

/** A head arm: where it pivots and its fixed length. */
export interface ArmPivot {
  px: number;
  py: number;
  len: number;
}

/**
 * Where the tip of a head arm of fixed length meets the ring of radius `r` round the platter's centre (cx, cy). The arm swings on an arc, so its length
 * never changes; a ring out of its reach is clamped to the nearest one it can reach. Of the two meeting points the one on the left of the line from the
 * pivot to the centre is taken, so the tip moves smoothly with `r`.
 */
export function armTip(
  { px, py, len }: ArmPivot,
  { cx, cy }: { cx: number; cy: number },
  r: number,
): { x: number; y: number } {
  const dx = cx - px,
    dy = cy - py,
    D = Math.hypot(dx, dy) || 1;
  const nearest = Math.abs(D - len) + 1e-6;
  const rr = Math.min(D + len, Math.max(nearest, r));
  const a = (len * len - rr * rr + D * D) / (2 * D),
    h = Math.sqrt(Math.max(0, len * len - a * a)),
    ux = dx / D,
    uy = dy / D;
  return { x: px + ux * a + uy * h, y: py + uy * a - ux * h };
}
