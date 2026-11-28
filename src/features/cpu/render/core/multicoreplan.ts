// The multicore die (see cpuplans.ts): core tiles in the die's middle (each core laid out for its own tile, then scaled to fit), a shared
// L2 at their east end and one system bus under them (nothing multicore is simulated yet).

import type { Block, CpuPlan, Link, PlanInput, Rect } from './cpuplan';
import * as cpufloor from './cpufloor';
import { dockLink } from '../die/glyphgeom';
import { DIE_PLAN } from '@/features/board/render/layout/layout';
import { pipeline } from './inorderplan';
import { outOfOrder } from './oooplan';
import { R, edgeLinks, fabric, links, ringTree } from './planring';
import type { Engine, Fit, L } from './plantypes';

/** The core's floorplan, from the engine of its architecture. */
export const engineOf = (i: PlanInput, fit: Fit): Engine => (i.arch === 'ooo' ? outOfOrder(i, fit) : pipeline(i, fit));

/** One core of a multicore die: the core's floorplan laid out in a w x h rectangle at the origin, its links routed in it. */
function coreTile(i: PlanInput, w: number, h: number): { blocks: Block[]; links: Link[] } {
  const { tree, specs } = engineOf(i, { cw: w, tile: true });
  const blocks: Block[] = [];
  cpufloor.place(tree, { x: 0, y: 0, w, h }, blocks);
  const have = new Set(blocks.map((b) => b.id));
  const inner = specs.filter((l) => have.has(l.from) && have.has(l.to));
  // docked into the symbols once the tile is placed (the symbols are drawn at the placed size)
  return { blocks, links: cpufloor.routeEdgeLinks({ x: -24, y: -24, w: w + 48, h: h + 48 }, blocks, inner) };
}

/** The width a core tile is laid out at before it is scaled into its cell on the die. */
export const CORE_TILE_W = 1136;
/** The gutter between core tiles. */
const TILE_GAP = 18;

/** The die around the tiles: the edge ring, and in its middle the region of the tiles, the shared L2 and the system bus. */
function ringAround(i: PlanInput): { region: Rect; blocks: Block[] } {
  const lines = i.l2Lines ?? 64;
  const shared = cpufloor.leaf('l2s', 'l2', {
    label: 'SHARED L2',
    cells: lines,
    sub: `${lines} lines · all cores`,
    px: 150,
    zone: 'edge',
  });
  // the core area holds a placeholder for the tiles
  const middle = cpufloor.row([cpufloor.leaf('__tiles', 'stage', { label: '' }), shared], { f: 1 });
  const holder = cpufloor.col([middle, fabric()], { f: 1, zone: 'core' });
  const ring: Block[] = [];
  cpufloor.placeEdge(ringTree(holder), R, ring);
  const region = ring.find((b) => b.id === '__tiles')?.rect;
  if (!region) {
    throw new Error('the multicore die has no tile region');
  }
  return { region, blocks: ring.filter((b) => b.id !== '__tiles') };
}

/** A grid of tiles: its columns and rows, the scale of a tile, and the height a tile is laid out at. */
interface Grid {
  cols: number;
  rows: number;
  s: number;
  th: number;
}

const cellOf = (region: Rect, cols: number, rows: number): [number, number] => [
  (region.w - (cols - 1) * TILE_GAP) / cols,
  (region.h - (rows - 1) * TILE_GAP) / rows,
];

/**
 * The tile grid: of every (cols x rows) that holds n tiles, each tile laid out at its cell's shape, the one whose tiles cover the most area
 * (a tall stack of wide tiles has the biggest scale but leaves the region half empty: a squarer grid fills it).
 */
function bestGrid(region: Rect, n: number): Grid {
  let best = { cols: 1, rows: n, s: 0, th: 0, area: 0 };
  for (let cols = 1; cols <= n; cols++) {
    if (n % cols !== 0) {
      continue;
    }
    const rows = n / cols;
    const [cellW, cellH] = cellOf(region, cols, rows);
    const th = Math.min(900, Math.max(380, Math.round((CORE_TILE_W * cellH) / cellW)));
    const s = Math.min(cellW / CORE_TILE_W, cellH / th),
      area = s * s * CORE_TILE_W * th;
    if (area > best.area + 1e-6) {
      best = { cols, rows, s, th, area };
    }
  }
  return best;
}

/** Where a point of the core tile lands on the die, in tile `k`. */
type At = (k: number, x: number, y: number) => [number, number];

function placer(region: Rect, { cols, rows, s, th }: Grid): At {
  const [cellW, cellH] = cellOf(region, cols, rows);
  return (k, x, y) => [
    Math.round(region.x + (k % cols) * (cellW + TILE_GAP) + (cellW - CORE_TILE_W * s) / 2 + x * s),
    Math.round(region.y + Math.floor(k / cols) * (cellH + TILE_GAP) + (cellH - th * s) / 2 + y * s),
  ];
}

/** One tile on the die: its number, where its points land, and its placed blocks. */
interface Tile {
  k: number;
  at: At;
  blocks: Block[];
}

function placedBlock(b: Block, k: number, at: At): Block {
  const p = `c${k}.`;
  const [a0, b0] = at(k, b.rect.x, b.rect.y),
    [a1, b1] = at(k, b.rect.x + b.rect.w, b.rect.y + b.rect.h);
  return {
    ...b,
    id: p + b.id,
    ...(b.parent === undefined ? {} : { parent: p + b.parent }),
    core: k,
    rect: { x: a0, y: b0, w: a1 - a0, h: b1 - b0 },
  };
}

/** A core's link in its tile, docked into its blocks; none when it shrinks to a point. */
function placedLink(l: Link, { k, at, blocks }: Tile): Link[] {
  const p = `c${k}.`;
  const pts = l.pts
    .map(([x, y]) => at(k, x, y))
    .filter((q, m, all) => {
      const last = all[m - 1];
      return last === undefined || q[0] !== last[0] || q[1] !== last[1];
    });
  if (pts.length < 2) {
    return [];
  }
  const a = blocks.find((b) => b.id === p + l.from),
    c = blocks.find((b) => b.id === p + l.to);
  const docked = a && c ? dockLink({ from: a, to: c, id: l.id }, pts) : pts;
  return [{ ...l, id: p + l.id, from: p + l.from, to: p + l.to, pts: docked }];
}

/** The `n` core tiles in `region`: each one's rectangle, blocks and inner links. */
function placeTiles(i: PlanInput, n: number, region: Rect) {
  const grid = bestGrid(region, n);
  const one = coreTile(i, CORE_TILE_W, grid.th);
  const at = placer(region, grid);
  const size = { w: Math.round(CORE_TILE_W * grid.s), h: Math.round(grid.th * grid.s) };
  return Array.from({ length: n }, (_, k) => {
    const blocks = one.blocks.map((b) => placedBlock(b, k, at));
    const [x, y] = at(k, 0, 0);
    const inner = one.links.flatMap((l) => placedLink(l, { k, at, blocks }));
    return { rect: { x, y, ...size }, blocks, links: inner };
  });
}

/** The edge links that name one core: a multicore die has its own for each core. */
const ONE_CORE = new Set(['irq-pc', 'clk-core']);

/** The links out of every tile: its caches into the shared L2, its device path to the system bus; the edge blocks hang off the system bus. */
function outerLinks(i: PlanInput, n: number): L[] {
  const cores = Array.from({ length: n }, (_, k) => `c${k}.`);
  const source = (i.icacheLines ?? 0) > 0 ? 'ic' : 'fetch';
  const device = i.arch === 'ooo' ? 'lsu' : 'dev';
  return [
    ...cores.flatMap((p): L[] => [
      [`${p}dc-l2`, 'mem', `${p}dc`, 'l2s', 3, undefined, true],
      [`${p}src-l2`, 'mem', `${p}${source}`, 'l2s', 3, undefined, true],
      [`${p}dev-fab`, 'mmio', `${p}${device}`, 'fabric', 2],
    ]),
    ...cores.map((p): L => [`${p}irq`, 'irq', 'intc', `${p}pc`, 1]),
    ['l2-fab', 'mem', 'l2s', 'fabric', 4, undefined, true],
    ...edgeLinks([], 'c0.pc', 'c0.fetch').filter(([id]) => !ONE_CORE.has(id)),
  ];
}

export function multicore(i: PlanInput): CpuPlan {
  const n = Math.max(2, Math.floor(i.cores ?? 2));
  const ring = ringAround(i);
  const tiles = placeTiles(i, n, ring.region);
  const blocks = [...ring.blocks, ...tiles.flatMap((t) => t.blocks)];
  const routed = cpufloor.routeLinks(DIE_PLAN, blocks, links(outerLinks(i, n)));
  return {
    arch: i.arch,
    cores: n,
    die: DIE_PLAN,
    blocks,
    links: [...tiles.flatMap((t) => t.links), ...routed],
    tiles: tiles.map((t) => t.rect),
  };
}
