// The plan of a disk's art: pure maths, no Pixi. It turns what the sim says is on the drive (`StorageSnap.fs`: runs of blocks, the files that own them, the
// wear of each group) into cells to draw: one cell per 8-block group, coloured by what it holds; `diskgeom.ts` lays the cells out per tier (the HDD's rings
// of sectors, the SATA SSD's four NAND dies, the NVMe's eight dies on four channels). `diskart.ts` draws it, `diskview.ts` animates it. Tested in
// diskplan.test.ts.

import type { FsRun } from '../sim/fs';
import type { StorageSnap } from '@/worker/game/types';
import { queueLanes } from './diskgeom';

export {
  ARCH,
  armTip,
  dieSlices,
  flatGrid,
  headTrack,
  platterCell,
  platterOf,
  queueLanes,
  type ArmPivot,
  type DieSlice,
} from './diskgeom';

/** Blocks in one cell (the media's wear group, `GROUP_BLOCKS` in sim/machine/storage.ts). */
export const CELL_BLOCKS = 8;

type CellKind = 'os' | 'spool' | 'program' | 'dataset' | 'meta' | 'free' | 'bad' | 'lost';

/** What wins when a cell holds blocks of several kinds: the worst news first, then what the system owns, then data, then free space. */
const RANK: Record<CellKind, number> = { bad: 7, lost: 6, os: 5, spool: 4, program: 3, dataset: 2, meta: 1, free: 0 };

export interface Cell {
  kind: CellKind;
  /** Share of the cell's blocks that hold data, 0..1 (a spool slot fills as jobs land; free is 0). */
  fill: number;
  /** The file that owns most of the cell (0 = none): datasets are coloured by owner. */
  file: number;
  /** Wear of the group, percent of its endurance. */
  wear: number;
}

/** One cell per group, from the runs of the ledger and the wear of each group. */
export function cellsOf(runs: readonly FsRun[], totalBlocks: number, wear: readonly number[] = []): Cell[] {
  const n = Math.ceil(totalBlocks / CELL_BLOCKS);
  const kind = Array.from({ length: n }, (): CellKind => 'free');
  const filled = Array.from({ length: n }, () => 0);
  /** Blocks of each file in a cell (no entry: no file owns one). */
  const own: (Map<number, number> | undefined)[] = [];
  for (const r of runs) {
    const first = Math.floor(r.start / CELL_BLOCKS),
      last = Math.floor((r.start + r.len - 1) / CELL_BLOCKS);
    for (let c = first; c <= last && c < n; c++) {
      const lo = Math.max(r.start, c * CELL_BLOCKS),
        hi = Math.min(r.start + r.len, (c + 1) * CELL_BLOCKS);
      const k = r.kind;
      if (RANK[k] > RANK[kind[c] ?? 'free']) {
        kind[c] = k;
      }
      if (r.filled && k !== 'free' && k !== 'bad') {
        filled[c] = (filled[c] ?? 0) + (hi - lo);
      }
      if (r.file) {
        (own[c] ??= new Map()).set(r.file, (own[c]?.get(r.file) ?? 0) + (hi - lo));
      }
    }
  }
  return kind.map((k, c) => {
    let file = 0,
      best = 0;
    for (const [f, v] of own[c] ?? []) {
      if (v > best) {
        best = v;
        file = f;
      }
    }
    const size = Math.min(CELL_BLOCKS, totalBlocks - c * CELL_BLOCKS);
    return {
      kind: k,
      fill: k === 'free' || k === 'bad' ? 0 : Math.min(1, (filled[c] ?? 0) / size),
      file: k === 'bad' ? 0 : file,
      wear: wear[c] ?? 0,
    };
  });
}

/** Number of owner colours the art has for datasets (more owners share them). */
const OWNER_COLORS = 4;

/** A stable colour slot for an owner id ("c12" and "c13" differ; the same owner is always the same). */
export function ownerSlot(owner: string): number {
  let h = 0;
  for (let i = 0; i < owner.length; i++) {
    h = (h * 31 + (owner.codePointAt(i) ?? 0)) >>> 0;
  }
  return h % OWNER_COLORS;
}

/** One line of the legend: what it is, how many blocks, and for datasets the colour slot of the owner. */
export interface LegendRow {
  key: string;
  label: string;
  kind: CellKind;
  blocks: number;
  slot: number;
}

/** The legend of a drive: the system's files by kind, one row per dataset owner, then lost, bad and free; empty rows left out, biggest datasets first. */
export function legendOf(s: Pick<StorageSnap, 'fs'>): LegendRow[] {
  const owners = new Map(s.fs.files.map((f) => [f.id, f]));
  const sys: Record<string, number> = { os: 0, spool: 0, program: 0, meta: 0 };
  const data = new Map<string, number>();
  let lost = 0,
    bad = 0,
    free = 0;
  for (const r of s.fs.runs) {
    if (r.kind === 'free') {
      free += r.len;
      continue;
    }
    if (r.kind === 'bad') {
      bad += r.len;
      continue;
    }
    if (r.kind === 'lost') {
      lost += r.len;
      continue;
    }
    const filled = r.filled ? r.len : 0;
    if (r.kind === 'dataset') {
      const o = owners.get(r.file)?.owner ?? '?';
      data.set(o, (data.get(o) ?? 0) + r.len);
    } else {
      sys[r.kind] = (sys[r.kind] ?? 0) + (r.kind === 'spool' ? filled : r.len);
    }
  }
  const rows: LegendRow[] = [];
  const add = (row: LegendRow) => {
    if (row.blocks > 0) {
      rows.push(row);
    }
  };
  /** The row of a kind that has no owner. */
  const addKind = (kind: CellKind, label: string, blocks: number) => {
    add({ key: kind, label, kind, blocks, slot: 0 });
  };
  addKind('os', 'OS', sys['os'] ?? 0);
  addKind('spool', 'Spool', sys['spool'] ?? 0);
  addKind('program', 'Programs', sys['program'] ?? 0);
  addKind('meta', 'Other', sys['meta'] ?? 0);
  for (const [o, v] of [...data].toSorted((a, b) => b[1] - a[1])) {
    add({ key: `d:${o}`, label: o, kind: 'dataset', blocks: v, slot: ownerSlot(o) });
  }
  addKind('lost', 'Lost', lost);
  addKind('bad', 'Bad blocks', bad);
  addKind('free', 'Free', free);
  return rows;
}

/** One row of the extent list: blocks `start..end` (inclusive), what they are and whose. */
export interface ExtentRow {
  start: number;
  end: number;
  kind: CellKind;
  owner: string;
}

/** The extents in LBA order, free space left out, at most `max` rows (the rest counted in `more`). */
export function extentRows(s: Pick<StorageSnap, 'fs'>, max: number): { rows: ExtentRow[]; more: number } {
  const owners = new Map(s.fs.files.map((f) => [f.id, f.owner]));
  const all: ExtentRow[] = [];
  for (const r of s.fs.runs) {
    if (r.kind === 'free') {
      continue;
    }
    all.push({
      start: r.start,
      end: r.start + r.len - 1,
      kind: r.kind,
      owner: r.kind === 'bad' ? '' : (owners.get(r.file) ?? (r.kind === 'meta' ? 'raw' : '')),
    });
  }
  return { rows: all.slice(0, max), more: Math.max(0, all.length - max) };
}

/** What the counter tier says, as text (the view only places it). */
export interface CounterRows {
  title: string;
  state: string;
  extents: string[];
  moreExtents: number;
  legend: LegendRow[];
  wear: { text: string; pct: number };
  queue: { text: string; lanes: number; lit: number };
  health: string;
}

const MOUNT_WORD: Record<string, string> = {
  unmounted: 'unmounted',
  scanning: 'scanning',
  repairing: 'repairing',
  mounted: 'mounted',
};

/** The state line: burnt, unformatted, or the filesystem and its mount phase (with the progress of a scan or repair). */
function stateText({ burnt, mount }: StorageSnap): string {
  if (burnt) {
    return 'BURNT';
  }
  if (mount.state === 'unformatted') {
    return 'unformatted';
  }
  const busy = mount.phase === 'scanning' || mount.phase === 'repairing';
  const progress = busy ? ` ${Math.round(mount.progress * 100)}%` : '';
  return `${mount.state} · ${MOUNT_WORD[mount.phase] ?? mount.phase}${progress}`;
}

export function counterRows(s: StorageSnap, maxExtents: number): CounterRows {
  const { rows, more } = extentRows(s, maxExtents);
  const pct = Math.round(s.wearPct);
  const q = queueLanes(s.queued, s.queueDepth);
  const frag = Math.round(s.fs.fragmentation * 100);
  const parts = [`frag ${frag}%`];
  if (s.badGroups > 0) {
    parts.push(`bad groups ${s.badGroups}`);
  }
  if (s.lostBlocks > 0) {
    parts.push(`lost ${s.lostBlocks} blocks`);
  }
  if (s.mirror) {
    parts.push('mirrored');
  }
  return {
    title: s.name,
    state: stateText(s),
    extents: rows.map((r) => `${r.start}-${r.end}  ${r.kind}${r.owner && r.owner !== r.kind ? ` ${r.owner}` : ''}`),
    moreExtents: more,
    legend: legendOf(s),
    wear: { text: `wear ${pct}%`, pct: Math.min(100, Math.max(0, pct)) },
    queue: { text: `queue ${s.queued}/${s.queueDepth}`, lanes: q.lanes, lit: q.lit },
    health: parts.join('  '),
  };
}

/** Whether the data shows dimmed: the drive is not mounted (the OS is down, or it is unformatted). A burnt drive shows everything lost instead. */
export const dimmed = (s: Pick<StorageSnap, 'mount' | 'burnt'>): boolean => !s.burnt && s.mount.phase !== 'mounted';
