// The floorplan of a drive's cutaway (pure, no Pixi): where the controller, the NAND dies, the channels, the platter and the head arm sit, in the
// drive's own units (0..w by 0..h, the body of the casing). The shapes are those of the CPU die's plan (`die/cpuplan.ts`: blocks with a rect and an
// optional cell grid, links as orthogonal polylines with lanes) so `diskart.ts` can draw them with the die's own art (`planFar`, `planNear`).
// The data in the cells is `diskplan.ts`. Tested in diskfloor.test.ts.

import type { Grid, Pt, Rect } from '../../cpu/render/core/cpuplan';
import * as planCells from './diskplan';
import type { DriveKind } from './drives';

type DiskBlockKind = 'iface' | 'ctrl' | 'cache' | 'nand' | 'queue' | 'pre';
type DiskLinkKind = 'host' | 'data' | 'channel' | 'ctl';

export interface DiskBlock {
  id: string;
  kind: DiskBlockKind;
  label: string;
  sub?: string;
  rect: Rect;
  grid?: Grid;
}
export interface DiskLink {
  id: string;
  kind: DiskLinkKind;
  from: string;
  to: string;
  pts: Pt[];
  lanes: 1 | 2 | 3 | 4;
}

export interface DiskPlan {
  w: number;
  h: number;
  blocks: DiskBlock[];
  links: DiskLink[];
  /** The NAND dies of a flash drive: the block and the slice of the capacity map it shows. */
  dies: { block: string; slice: planCells.DieSlice }[];
  /** The hard disk's platter and head arm (the HDD has no dies). */
  platter?: { cx: number; cy: number; R: number; hub: number; tracks: number; sectors: number };
  arm?: planCells.ArmPivot;
}

/** The body a drive's parts are placed in. */
type Body = Pick<DiskPlan, 'w' | 'h'>;
/** Blocks and the links between them, in drawing order. */
type Parts = Pick<DiskPlan, 'blocks' | 'links'>;

/** The head arm: fixed length, long enough to reach the innermost ring of the platter from its pivot. */
const armOf = ([px, py]: Pt, { cx, cy, R }: { cx: number; cy: number; R: number }): planCells.ArmPivot => ({
  px,
  py,
  len: Math.max(R * 1.05, Math.hypot(cx - px, cy - py) - R * 0.1),
});

const rect = ([x, y]: Pt, [w, h]: Pt): Rect => ({ x, y, w, h });
const midY = (r: Rect): number => r.y + r.h / 2;

/** A straight link down from the middle of the bottom edge of `from` to the top of `to`. */
function dropLink(kind: DiskLinkKind, from: DiskBlock, to: DiskBlock): DiskLink {
  const x = from.rect.x + from.rect.w / 2;
  const pts: Pt[] = [
    [x, from.rect.y + from.rect.h],
    [x, to.rect.y],
  ];
  return { id: `${from.id}-${to.id}`, kind, from: from.id, to: to.id, pts, lanes: 2 };
}

/** The controller board of a hard disk: the interface, the controller and the preamp, stacked beside the platter. */
function hddBoard({ w, h }: Body): Parts {
  const iface: DiskBlock = {
    id: 'iface',
    kind: 'iface',
    label: 'SATA',
    rect: rect([w * 0.8, h * 0.06], [w * 0.16, h * 0.14]),
  };
  const ctrl: DiskBlock = {
    id: 'ctrl',
    kind: 'ctrl',
    label: 'CONTROLLER',
    sub: 'servo + cache',
    rect: rect([w * 0.76, h * 0.34], [w * 0.2, h * 0.3]),
  };
  const pre: DiskBlock = {
    id: 'pre',
    kind: 'pre',
    label: 'PREAMP',
    sub: 'head amp',
    rect: rect([w * 0.76, h * 0.74], [w * 0.2, h * 0.14]),
  };
  return { blocks: [iface, ctrl, pre], links: [dropLink('host', iface, ctrl), dropLink('data', ctrl, pre)] };
}

/** A hard disk: the platter with its head arm, and the controller board. */
function hddPlan(body: Body, cells: number): DiskPlan {
  const { w, h } = body;
  const { tracks, sectors } = planCells.platterOf(cells);
  const R = Math.min(h * 0.44, w * 0.36);
  const platter = { cx: w * 0.38, cy: h * 0.5, R, hub: R * 0.16, tracks, sectors };
  return { w, h, ...hddBoard(body), dies: [], platter, arm: armOf([w * 0.715, h * 0.9], platter) };
}

/** The controller side of a flash drive: the interface, the controller and its DRAM. */
function flashBoard({ w, h }: Body, nvme: boolean): Parts & { ctrl: Rect } {
  const iface: DiskBlock = {
    id: 'iface',
    kind: 'iface',
    label: nvme ? 'PCIe x4' : 'SATA',
    rect: nvme ? rect([w * 0.02, h * 0.4], [w * 0.09, h * 0.2]) : rect([w * 0.03, h * 0.38], [w * 0.1, h * 0.24]),
  };
  const ctrl: DiskBlock = {
    id: 'ctrl',
    kind: 'ctrl',
    label: 'CONTROLLER',
    sub: nvme ? 'FTL, 4 channels' : 'FTL, 1 channel',
    rect: nvme ? rect([w * 0.17, h * 0.25], [w * 0.16, h * 0.5]) : rect([w * 0.2, h * 0.3], [w * 0.18, h * 0.4]),
  };
  const cache: DiskBlock = {
    id: 'cache',
    kind: 'cache',
    label: 'DRAM',
    sub: 'map cache',
    rect: nvme ? rect([w * 0.17, h * 0.82], [w * 0.16, h * 0.12]) : rect([w * 0.2, h * 0.78], [w * 0.18, h * 0.14]),
  };
  const y = midY(iface.rect);
  const host: DiskLink = {
    id: 'iface-ctrl',
    kind: 'host',
    from: 'iface',
    to: 'ctrl',
    pts: [
      [iface.rect.x + iface.rect.w, y],
      [ctrl.rect.x, y],
    ],
    lanes: nvme ? 4 : 2,
  };
  return { blocks: [iface, ctrl, cache], links: [host, dropLink('data', ctrl, cache)], ctrl: ctrl.rect };
}

/** The NVMe queue block and its link into the top of the controller. */
function queuePart({ w, h }: Body, ctrl: Rect): { block: DiskBlock; link: DiskLink } {
  const q = rect([w * 0.02, h * 0.08], [w * 0.09, h * 0.24]);
  return {
    block: { id: 'queue', kind: 'queue', label: 'QUEUES', rect: q, grid: { cols: 1, rows: 8, count: 8 } },
    link: {
      id: 'queue-ctrl',
      kind: 'ctl',
      from: 'queue',
      to: 'ctrl',
      pts: [
        [q.x + q.w, midY(q)],
        [ctrl.x + ctrl.w * 0.3, midY(q)],
        [ctrl.x + ctrl.w * 0.3, ctrl.y],
      ],
      lanes: 1,
    },
  };
}

/** The grid the NAND dies sit in: its columns, the first die's corner (x0, y0), the pitch (dx, dy) and the die size (dw, dh). */
interface DieGrid {
  cols: number;
  x0: number;
  dx: number;
  dw: number;
  y0: number;
  dy: number;
  dh: number;
}

const dieGrid = ({ w, h }: Body, nvme: boolean): DieGrid =>
  nvme
    ? { cols: 4, x0: w * 0.42, dx: w * 0.145, dw: w * 0.125, y0: h * 0.1, dy: h * 0.45, dh: h * 0.37 }
    : { cols: 2, x0: w * 0.5, dx: w * 0.23, dw: w * 0.2, y0: h * 0.08, dy: h * 0.46, dh: h * 0.38 };

/** The block of NAND die `i`, in rows of `cols`. */
function nandBlock(g: DieGrid, s: planCells.DieSlice, i: number): DiskBlock {
  const c = i % g.cols,
    r = Math.floor(i / g.cols);
  return {
    id: `nand${i}`,
    kind: 'nand',
    label: `NAND ${i}`,
    rect: rect([g.x0 + c * g.dx, g.y0 + r * g.dy], [g.dw, g.dh]),
    grid: { cols: s.cols, rows: s.rows, count: s.count },
  };
}

const channel = (id: string, to: string, pts: Pt[]): DiskLink => ({
  id,
  kind: 'channel',
  from: 'ctrl',
  to,
  pts,
  lanes: 1,
});

/** NVMe: one rail per channel in the gap between the two rows, a stub up and a stub down at its column. */
function nvmeChannels({ w }: Body, ctrl: Rect, g: DieGrid): DiskLink[] {
  const gapTop = g.y0 + g.dh,
    gapBot = g.y0 + g.dy,
    right = ctrl.x + ctrl.w;
  const links: DiskLink[] = [];
  for (let c = 0; c < g.cols; c++) {
    const railY = gapTop + ((gapBot - gapTop) * (c + 1)) / (g.cols + 1),
      x = g.x0 + c * g.dx + g.dw / 2,
      sy = ctrl.y + ((c + 0.5) * ctrl.h) / g.cols,
      bx = right + w * 0.03 + c * w * 0.012;
    const up: Pt[] = [
      [right, sy],
      [bx, sy],
      [bx, railY],
      [x, railY],
      [x, gapTop],
    ];
    const down: Pt[] = [
      [x, railY],
      [x, gapBot],
    ];
    links.push(channel(`ch${c}`, `nand${c}`, up), channel(`ch${c}b`, `nand${c + g.cols}`, down));
  }
  return links;
}

/** SATA: one shared channel, a bus down the left of the dies with a stub into each. */
function sataChannels(busX: number, ctrl: Rect, nand: DiskBlock[]): DiskLink[] {
  const cy = midY(ctrl);
  return nand.map((d, i) => {
    const y = midY(d.rect);
    return channel(`ch${i}`, d.id, [
      [ctrl.x + ctrl.w, cy],
      [busX, cy],
      [busX, y],
      [d.rect.x, y],
    ]);
  });
}

function flashPlan(kind: Exclude<DriveKind, 'hdd'>, body: Body, cells: number): DiskPlan {
  const { w, h } = body;
  const nvme = kind === 'ssd-nvme',
    a = planCells.ARCH[kind];
  const board = flashBoard(body, nvme);
  const grid = dieGrid(body, nvme);
  const slices = planCells.dieSlices(cells, a.dies, a.channels);
  const nand = slices.map((s, i) => nandBlock(grid, s, i));
  const queues = nvme ? [queuePart(body, board.ctrl)] : [];
  const channels = nvme ? nvmeChannels(body, board.ctrl, grid) : sataChannels(grid.x0 - w * 0.05, board.ctrl, nand);
  return {
    w,
    h,
    blocks: [...board.blocks, ...queues.map((q) => q.block), ...nand],
    links: [...board.links, ...queues.map((q) => q.link), ...channels],
    dies: slices.map((slice, i) => ({ block: `nand${i}`, slice })),
  };
}

/**
 * The floorplan of a drive of `kind` in a body of `w` by `h`, holding `cells` capacity cells. A hard disk is a platter, an arm and a controller; a SATA
 * SSD is one controller on one channel to four dies; an NVMe has more dies on four channels, and a queue block.
 */
export function diskPlan(kind: DriveKind, body: Body, cells: number): DiskPlan {
  return kind === 'hdd' ? hddPlan(body, cells) : flashPlan(kind, body, cells);
}
