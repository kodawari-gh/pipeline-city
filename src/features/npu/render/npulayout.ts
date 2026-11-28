import { specsOfKind } from '../../board/sim/specs';
import { must } from '../../cpu/sim/must';
import { NPU_LIST_SHOWN } from '../sim/port';
import { NPU_TILES } from '@/core/sim/memmap';
import { arrayGeom, descGeom, npuGlyphArea, tilesGeom } from './npuglyph';
import type { NpuPlan, NpuPlanInput } from './npuplan';
import { NPU_GAP, NPU_MEM, npuDie, npuPlan } from './npuplans';
import type { Rect } from '../../board/render/layout/layout';

// The AI card in its PCIe slot (docs/ACCEL.md "NPU internal view"), in card-local units: (0, 0) is the PCB's north-west corner, like `gpulayout`. The die
// (its plan is `npu/npuplans.ts`, drawn 1 : 1) lies under a lid at the card's offset; the PCB reaches west over the slot's bracket and east over the tail.
// The tooltip test enumerates the hover ids from here, so a part cannot be drawn without a description: each block of the die, each tile register, each
// row of the descriptor queue, each multiply-accumulate cell of the array (`mac<row>x<col>`), and the lid.

/** Where the die starts on the card, and the tail behind it (power lead, heatsink). */
const DIE_AT = { x: 160, y: 50 },
  TAIL = 100,
  LID_PAD = 8;
/** What is left under the dies. */
const BOTTOM = 50;

/** The plan input of a card from its spec's `visual` key (`npu-1`, `npu-2`). */
export function npuInputOf(visual: string): NpuPlanInput {
  const s = specsOfKind('npu').find((x) => x.visual === visual);
  return { grid: s?.npu?.grid ?? 4, memBytes: s?.npu?.memBytes ?? 8192, lanes: s?.pcieWidth ?? 4 };
}

/** Card size by the spec's `visual` key. */
export const NPU_LEN: Record<string, number> = Object.fromEntries(
  specsOfKind('npu').map((s) => [
    s.visual,
    DIE_AT.x + npuDie(must(s.npu, 'card spec').grid).w + NPU_GAP + NPU_MEM.w + TAIL,
  ]),
);
export const NPU_H: Record<string, number> = Object.fromEntries(
  specsOfKind('npu').map((s) => [s.visual, DIE_AT.y + npuDie(must(s.npu, 'card spec').grid).h + BOTTOM]),
);

export interface NpuGeo {
  visual: string;
  grid: number;
  /** The PCB. */
  w: number;
  h: number;
  /** The two dies side by side (the plan's layout space), the main die and the card memory's, and the lid over the main die, card-local. */
  die: Rect;
  core: Rect;
  memory: Rect;
  lid: Rect;
  origin: { x: number; y: number };
  plan: NpuPlan;
}

const cache = new Map<string, NpuGeo>();

/** A rectangle of the die moved to card-local units. */
const onCard = (g: Pick<NpuGeo, 'origin'>, r: Rect): Rect => ({
  x: r.x + g.origin.x,
  y: r.y + g.origin.y,
  w: r.w,
  h: r.h,
});

/** The geometry of a card by its spec's `visual` key. */
export function npuGeo(visual: string): NpuGeo {
  const hit = cache.get(visual);
  if (hit) {
    return hit;
  }
  const input = npuInputOf(visual),
    plan = npuPlan(input),
    d = plan.die;
  const geo: NpuGeo = {
    visual,
    grid: input.grid,
    w: NPU_LEN[visual] ?? DIE_AT.x + d.w + TAIL,
    h: NPU_H[visual] ?? DIE_AT.y + d.h + BOTTOM,
    die: { x: DIE_AT.x, y: DIE_AT.y, w: d.w, h: d.h },
    core: onCard({ origin: DIE_AT }, plan.core),
    memory: onCard({ origin: DIE_AT }, plan.memory),
    lid: { x: DIE_AT.x - LID_PAD, y: DIE_AT.y - LID_PAD, w: plan.core.w + 2 * LID_PAD, h: plan.core.h + 2 * LID_PAD },
    origin: { ...DIE_AT },
    plan,
  };
  cache.set(visual, geo);
  return geo;
}

/** A hoverable part: the id without its slot (`array`, `mac2x3`; the full id is `pcie1.array`), its card-local rectangle, and whether it is a part of the zoomed-in view (the lid is seen from afar) and of the closest one (a cell, a tile, a row). */
export interface NpuPart {
  id: string;
  rect: Rect;
  inner: boolean;
  fine: boolean;
}

/** Every part with an id, most specific first (the first hit wins): the cells of the array, the tile registers, the rows of the queue, each block of the die, then the lid over them. */
export function npuParts(g: NpuGeo): NpuPart[] {
  const out: NpuPart[] = [],
    K = g.grid,
    block = (id: string) =>
      must(
        g.plan.blocks.find((b) => b.id === id),
        `card block ${id}`,
      );
  const fine = (id: string, r: Rect): NpuPart => ({ id, rect: onCard(g, r), inner: true, fine: true });
  const arr = npuGlyphArea(block('array')),
    tiles = npuGlyphArea(block('tiles')),
    desc = npuGlyphArea(block('desc'));
  if (arr) {
    for (const [k, r] of arrayGeom(arr, K).cells.entries()) {
      out.push(fine(`mac${Math.floor(k / K)}x${k % K}`, r));
    }
  }
  if (tiles) {
    for (const [k, t] of tilesGeom(tiles, K).slice(0, NPU_TILES).entries()) {
      out.push(fine(`tile${k}`, t.box));
    }
  }
  if (desc) {
    for (const [k, r] of descGeom(desc).rows.slice(0, NPU_LIST_SHOWN).entries()) {
      out.push(fine(`entry${k}`, r.row));
    }
  }
  for (const b of g.plan.blocks) {
    out.push({ id: b.id, rect: onCard(g, b.rect), inner: true, fine: false });
  }
  out.push({ id: 'lid', rect: g.lid, inner: false, fine: false });
  return out;
}

/** The ids of every part of a card in PCIe slot `slot` (`pcie0`..), for the hover table and its test. */
export const npuIds = (visual: string, slot: string): string[] =>
  npuParts(npuGeo(visual)).map((p) => `${slot}.${p.id}`);
