// A multicore plan taken apart for the live die (docs/DIE.md "Core tiles"): the shared part (edge ring, shared L2, system bus, the wires out of the
// tiles) and one ordinary single-core plan per tile, in die coordinates, so each tile runs the same replay as a single-core die with its own
// hardware core's trace. Pure.

import type { Block, CpuPlan, Link, Rect } from './cpuplan';
import { CORE_TILE_W } from './multicoreplan';

export interface CoreTile {
  /** The tile as a single-core plan: ids without the `c<k>.` prefix, positions still on the die. */
  plan: CpuPlan;
  rect: Rect;
  /**
   * The plan the replay moves on: the tile plus the shared blocks and the wires between them (the shared L2 is called `l2` here, as on a single-core
   * die), so a miss sends packets out through the L2, the system bus and the memory controller, and an interrupt comes in from the controller.
   */
  motion: CpuPlan;
  /** How much smaller than a single-core die the tile is: its zoom is the die's zoom times this. */
  scale: number;
}

export interface SplitPlan {
  /** Everything that is not inside a tile (the tiles' blocks are left out; the wires between a tile and the shared part stay). */
  shared: CpuPlan;
  tiles: CoreTile[];
}

const coreOf = (id: string) => /^c(?<core>\d+)\./u.exec(id)?.groups?.['core'];
const isShared = (id: string) => coreOf(id) === undefined;
const sharedName = (id: string) => (id === 'l2s' ? 'l2' : id);
/** A wire inside one core tile. */
const isInner = (l: Link) => coreOf(l.from) !== undefined && coreOf(l.from) === coreOf(l.to);

/** A tile's block under its single-core id (the `prefix` cut off). */
function localBlock(b: Block, prefix: string): Block {
  const { core: _core, ...rest } = b;
  const parent = b.parent !== undefined && b.parent !== '' ? { parent: b.parent.slice(prefix.length) } : {};
  return { ...rest, id: b.id.slice(prefix.length), ...parent };
}

/** A wire under new ids. */
const renamedLink = (l: Link, id: string, ends: Pick<Link, 'from' | 'to'>): Link => ({ ...l, id, ...ends });
const renamedBlock = (b: Block, id: string): Block => ({ ...b, id });

/** Tile `k` of the plan: its own single-core plan, and the plan its replay moves on (with the `shared` blocks). */
function coreTile(plan: CpuPlan, shared: Block[], { rect, k }: { rect: Rect; k: number }): CoreTile {
  const p = `c${k}.`;
  const own = (id: string) => id.startsWith(p);
  const strip = (id: string) => (own(id) ? id.slice(p.length) : sharedName(id));
  const blocks = plan.blocks.filter((b) => b.core === k).map((b) => localBlock(b, p));
  const links = plan.links
    .filter((l) => own(l.from) && own(l.to))
    .map((l) => renamedLink(l, l.id.slice(p.length), { from: l.from.slice(p.length), to: l.to.slice(p.length) }));
  // the wires of this tile to the shared part, and the shared part's own
  const out = plan.links
    .filter(
      (l) => (own(l.from) && isShared(l.to)) || (isShared(l.from) && own(l.to)) || (isShared(l.from) && isShared(l.to)),
    )
    .map((l) =>
      renamedLink(l, own(l.from) || own(l.to) ? strip(l.id) : l.id, { from: strip(l.from), to: strip(l.to) }),
    );
  const die = rect;
  return {
    plan: { arch: plan.arch, cores: 1, die, blocks, links },
    rect,
    motion: {
      arch: plan.arch,
      cores: 1,
      die,
      blocks: [...blocks, ...shared.map((b) => renamedBlock(b, sharedName(b.id)))],
      links: [...links, ...out],
    },
    scale: rect.w / CORE_TILE_W,
  };
}

/** The plan split into its shared part and its core tiles, or null for a single-core plan. */
export function splitPlan(plan: CpuPlan): SplitPlan | null {
  const rects = plan.tiles;
  if (plan.cores < 2 || !rects) {
    return null;
  }
  const shared = plan.blocks.filter((b) => b.core === undefined);
  const tiles = rects.map((rect, k) => coreTile(plan, shared, { rect, k }));
  return {
    shared: {
      arch: plan.arch,
      cores: plan.cores,
      die: plan.die,
      blocks: shared,
      links: plan.links.filter((l) => !isInner(l)),
      tiles: rects,
    },
    tiles,
  };
}
