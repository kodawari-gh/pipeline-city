// The floorplan of each GPU tier (see gpuplan.ts for the data model, die/cpufloor.ts for the layout engine and the router). The host link and
// the launch registers sit in the west; the SM (the front end, the warps, the registers and lanes, the memory path) fills the middle; the
// card memory is in the east. A multi-SM card stacks one framed SM per row and gives the L2 and the card memory the east column.

import * as cpuplan from '@/features/cpu/render/core/cpuplan';
import * as cpufloor from '@/features/cpu/render/core/cpufloor';
import type { GpuBlock, GpuBlockKind, GpuPlan, GpuPlanInput } from './gpuplan';
import { leaf, mainDie } from './gpusm';

/** Margins round the blocks: the bond pads run in them, and the south one carries the title and the legend. */
export const DIE_MARGIN = { x: 24, top: 24, bottom: 40 };

/**
 * The main die's size by kind: about 3:2, as a die is, and big enough for the labels and symbols to read (docs/GPU.md section 7). The card memory is a chip of its own beside it (`GPU_MEM`), so the
 * main die holds only the SM, the host link and the L2.
 */
export const GPU_DIE: Record<GpuPlanInput['kind'], { w: number; h: number }> = {
  simd: { w: 1350, h: 900 },
  warp: { w: 1500, h: 1000 },
  multi: { w: 1950, h: 1300 },
};

/** The memory die: the card memory's map of 64 x 40 cells with its row buffer under it, inside the margins. `DIE_GAP`: the gap between the two dies, where the wires cross. */
export const GPU_MEM = { w: 640, h: 520 };
export const DIE_GAP = 180;

/** Room a symbol keeps beside its cell grid: the register file's row decoder (left) and its operand latches (under), a cache's index decoder (left) and its tag compare (under). */
export function cellInset(b: Pick<GpuBlock, 'kind' | 'rect'>): { l: number; b: number } {
  const { w, h } = b.rect;
  if (b.kind === 'regfile') {
    return { l: w >= 110 ? 16 : 0, b: h >= 200 ? 28 : 0 };
  }
  if (b.kind === 'l1' || b.kind === 'l2') {
    return { l: w >= 90 ? 12 : 0, b: h >= 130 ? 24 : 0 };
  }
  return { l: 0, b: 0 };
}

/** The cell rectangles of a block's grid (die coordinates, row by row), under the block's name (and inside `cellInset`); about the area `gridExact` was asked for in `make`. */
export function gpuCells(b: Pick<GpuBlock, 'kind' | 'rect' | 'grid'>): cpuplan.Rect[] {
  const g = b.grid;
  if (!g) {
    return [];
  }
  const r = b.rect,
    head = r.h >= 70 ? 44 : r.h * 0.55,
    ins = cellInset(b);
  const gx = r.x + 8 + ins.l,
    gy = r.y + head,
    gw = r.w - 16 - ins.l,
    gh = r.y + r.h - 6 - ins.b - gy;
  if (gw <= 8 || gh <= 6) {
    return [];
  }
  const cw = gw / g.cols,
    ch = gh / g.rows;
  return Array.from({ length: g.count }, (_, k) => ({
    x: gx + (k % g.cols) * cw + 1,
    y: gy + Math.floor(k / g.cols) * ch + 1,
    w: Math.max(1.5, cw - 2),
    h: Math.max(1.5, ch - 2),
  }));
}

type K = GpuBlockKind;
const kb = (b: number) => `${b / 1024} KB`;

function make(s: cpufloor.Spec<K>, r: GpuBlock['rect'], parent: string | undefined): GpuBlock {
  const b: GpuBlock = { id: s.id, kind: s.kind, label: s.label, rect: { ...r } };
  if (s.sub !== undefined && s.sub !== '') {
    b.sub = s.sub;
  }
  if (parent !== undefined && parent !== '') {
    b.parent = parent;
  }
  const sm = /(?<=^sm)\d+/u.exec(s.id);
  if (sm) {
    b.sm = Number(sm[0]);
  }
  if (s.shape) {
    b.grid = { cols: s.shape[0], rows: s.shape[1], count: s.shape[0] * s.shape[1] };
  } else if (s.cells !== undefined && s.cells !== 0) {
    b.grid = cpuplan.gridExact(s.cells, r.w - 16, Math.max(8, r.h - 44));
  }
  return b;
}

/** Stack slots of an execution mask. */
const MASK_SLOTS = 8;

/** The mask strip (one bit per lane) and the stack slots in the lower part of a mask block (die coordinates). */
export function maskParts(
  r: cpuplan.Rect,
  bits: number,
): { strip: cpuplan.Rect; bits: cpuplan.Rect[]; stack: cpuplan.Rect; slots: cpuplan.Rect[] } {
  const head = Math.min(44, Math.max(24, r.h * 0.4)),
    body = r.h - head - 6,
    bh = Math.max(4, body * 0.4),
    sh = Math.max(4, Math.min(16, body * 0.4));
  const strip: cpuplan.Rect = { x: r.x + 8, y: r.y + head, w: r.w - 16, h: bh },
    bw = strip.w / bits;
  const sw = Math.min(16, (r.w - 16) / MASK_SLOTS - 3),
    y = r.y + head + bh + Math.max(2, body * 0.12);
  return {
    strip,
    bits: Array.from({ length: bits }, (_, k) => ({ x: strip.x + k * bw, y: strip.y, w: bw - 1, h: bh })),
    stack: { x: r.x + 8, y, w: MASK_SLOTS * (sw + 3) - 3, h: sh },
    slots: Array.from({ length: MASK_SLOTS }, (_, k) => ({ x: r.x + 8 + k * (sw + 3), y, w: sw, h: sh })),
  };
}

const cache = new Map<string, GpuPlan>();

/** A die's rect inside the margins. */
const inner = (r: cpuplan.Rect): cpuplan.Rect => ({
  x: r.x + DIE_MARGIN.x,
  y: r.y + DIE_MARGIN.top,
  w: r.w - 2 * DIE_MARGIN.x,
  h: r.h - DIE_MARGIN.top - DIE_MARGIN.bottom,
});

/** The blocks of both dies, with the card memory's size and each block's SM. */
function placeBlocks(
  i: GpuPlanInput,
  tree: cpufloor.Node<K>,
  dies: { core: cpuplan.Rect; memory: cpuplan.Rect },
): GpuBlock[] {
  const blocks: GpuBlock[] = [];
  const placing: cpufloor.Placing<K, GpuBlock> = { out: blocks, mk: (s, r, { parent }) => make(s, r, parent) };
  cpufloor.placeTree(tree, inner(dies.core), placing);
  const dramLeaf = leaf('dram', 'dram', { label: 'CARD MEMORY', sub: kb(i.memBytes) });
  cpufloor.placeTree(dramLeaf, inner(dies.memory), placing);
  const byId = new Map(blocks.map((b) => [b.id, b]));
  const dram = byId.get('dram');
  if (dram) {
    dram.bytes = i.memBytes;
  }
  for (const b of blocks) {
    if (b.parent !== undefined && b.sm === undefined) {
      b.sm = byId.get(b.parent)?.sm;
    }
  }
  return blocks;
}

/** The floorplan of a card (cached by its input). */
export function gpuPlan(i: GpuPlanInput, size: { w: number; h: number } = GPU_DIE[i.kind]): GpuPlan {
  const key = JSON.stringify([i, size]);
  const hit = cache.get(key);
  if (hit) {
    return hit;
  }
  // the main die at the origin, the memory die beside it over the gap, its south edge on the main die's (the way out to the memory leaves the SM's south east corner)
  const core = { x: 0, y: 0, w: size.w, h: size.h },
    memory = { x: size.w + DIE_GAP, y: size.h - GPU_MEM.h, w: GPU_MEM.w, h: GPU_MEM.h };
  const die = { x: 0, y: 0, w: memory.x + memory.w, h: size.h };
  const { tree, specs } = mainDie(i);
  const blocks = placeBlocks(i, tree, { core, memory });
  const plan: GpuPlan = {
    input: i,
    die,
    core,
    memory,
    blocks,
    links: cpufloor.routeWires({ die, blocks, specs, tag: 'gpuplan' }),
  };
  cache.set(key, plan);
  return plan;
}
