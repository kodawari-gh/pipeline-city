// The floorplans of each CPU architecture (see cpuplan.ts for the data model, cpufloor.ts for the layout engine, docs/DIE.md for the grammar).
//
// planring.ts has the edge ring and what every die shares, plancore.ts what both engines share, inorderplan.ts and oooplan.ts the two
// engines, multicoreplan.ts the die with several cores.

import type { Block, CpuPlan, PlanInput } from './cpuplan';
import * as cpufloor from './cpufloor';
import { DIE_PLAN } from '@/features/board/render/layout/layout';
import { engineOf, multicore } from './multicoreplan';
import { CORE, R, ringTree } from './planring';

const cache = new Map<string, CpuPlan>();

/** The die of one core: its engine's floorplan inside the edge ring. */
function single(i: PlanInput): CpuPlan {
  const { tree, specs } = engineOf(i, { cw: CORE.w, tile: false });
  const blocks: Block[] = [];
  cpufloor.placeEdge(ringTree(tree), R, blocks);
  return { arch: i.arch, cores: 1, die: DIE_PLAN, blocks, links: cpufloor.routeLinks(DIE_PLAN, blocks, specs) };
}

export function cpuPlan(i: PlanInput): CpuPlan {
  const key = JSON.stringify(i);
  const hit = cache.get(key);
  if (hit) {
    return hit;
  }
  const plan = (i.cores ?? 1) > 1 ? multicore(i) : single(i);
  cache.set(key, plan);
  return plan;
}
