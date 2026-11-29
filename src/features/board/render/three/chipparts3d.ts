// The parts a live face's hits can find (chips3d.ts): the die's blocks (a network card's, or the motherboard's Ethernet chip's: the blocks of its
// controller's plan, in the die's frame), a card's cells, the router's blocks.
import type { CpuSpec } from '@/features/board/sim/specs';
import { DEVICE_LOD } from '@/core/render/lod/lod';
import type { Rect } from '@/core/render/three/artlod';
import { planOf } from '@/features/cpu/render/die/dieart';
import { gpuParts, gpuPlan, moveRect } from '@/features/gpu/render/gpulayout';
import { npuGeo, npuParts } from '@/features/npu/render/npulayout';
import { nicGeo, nicParts } from '@/features/network/render/nic/niclayout';
import { routerParts } from '@/features/network/render/router/routerlayout';
import type * as routerTypes from '@/features/network/render/router/routerlayout';
import { tpmGeo, tpmParts } from '@/features/tpm/render/tpmlayout';
import type { Face } from './chipface3d';

/** What the machine holds that the faces' parts come from. */
export interface PartSources {
  cpuSpec: CpuSpec | null;
  routerGeo: routerTypes.RouterGeo | null;
  cards: Map<string, { visual: string; origin: { x: number; y: number } }>;
  tpms: Map<string, { visual: string; hdr: Rect }>;
  nics: Map<string, { visual: string; index: number }>;
}

/** A part to point at: its id, its rect, and the zoom it takes. */
export interface HitPart {
  id: string;
  rect: Rect;
  min: number;
}

const part = (id: string, rect: Rect, min: number): HitPart => ({ id, rect, min });

const inSlot = <T>(map: Map<string, T>, f: Face): T | undefined => (f.slot === undefined ? undefined : map.get(f.slot));

function dieHits({ cpuSpec }: PartSources): HitPart[] {
  if (!cpuSpec) {
    return [];
  }
  return planOf(cpuSpec)
    .blocks.filter((b) => b.kind !== 'stage')
    .map((b) => part(`cpu.${b.kind}`, b.rect, DEVICE_LOD.die.hover));
}

function tpmHits(src: PartSources, f: Face): HitPart[] {
  const m = inSlot(src.tpms, f);
  if (!m) {
    return [];
  }
  return tpmParts(tpmGeo(m.visual, m.hdr)).map((p) =>
    part(`${f.slot}.${p.id}`, p.rect, p.inner ? DEVICE_LOD.tpm.hover : DEVICE_LOD.tpm.lid),
  );
}

function nicHits(src: PartSources, f: Face): HitPart[] {
  const n = inSlot(src.nics, f);
  if (!n) {
    return [];
  }
  return nicParts(nicGeo(n.visual, n.index)).map((p) => part(`${f.slot}.${p.id}`, p.rect, DEVICE_LOD.nic.hover));
}

function routerHits({ routerGeo }: PartSources): HitPart[] {
  return routerGeo ? routerParts(routerGeo).map((p) => part(p.id, p.rect, DEVICE_LOD.router.hover)) : [];
}

function gpuHits(src: PartSources, f: Face): HitPart[] {
  const c = inSlot(src.cards, f);
  if (!c) {
    return [];
  }
  return gpuParts(gpuPlan(c.visual)).map((p) =>
    part(`${f.slot}.${p.id}`, moveRect(p.rect, c.origin), p.inner ? DEVICE_LOD.gpu.hover : DEVICE_LOD.gpu.fan),
  );
}

function npuZoom({ fine, inner }: { fine?: boolean | undefined; inner?: boolean | undefined }): number {
  if (fine === true) {
    return DEVICE_LOD.npu.fine;
  }
  return inner === true ? DEVICE_LOD.npu.hover : DEVICE_LOD.npu.lid;
}

function npuHits(src: PartSources, f: Face): HitPart[] {
  const c = inSlot(src.cards, f);
  if (!c) {
    return [];
  }
  return npuParts(npuGeo(c.visual)).map((p) => part(`${f.slot}.${p.id}`, moveRect(p.rect, c.origin), npuZoom(p)));
}

const HITS: Record<Face['kind'], (src: PartSources, f: Face) => HitPart[]> = {
  die: dieHits,
  tpm: tpmHits,
  nic: nicHits,
  router: routerHits,
  gpu: gpuHits,
  npu: npuHits,
  // (a card's lit copper has no parts to point at: it only lights)
  nictrace: () => [],
};

export const partsOf = (src: PartSources, f: Face): HitPart[] => HITS[f.kind](src, f);

/** The part under the layout point (`x`, `y`) at `zoom`: the smallest rectangle wins. Null: none. */
export function smallestAt(
  parts: readonly HitPart[],
  { x, y, zoom }: { x: number; y: number; zoom: number },
): string | null {
  let best: string | null = null,
    area = Infinity;
  for (const h of parts) {
    if (zoom < h.min || x < h.rect.x || x > h.rect.x + h.rect.w || y < h.rect.y || y > h.rect.y + h.rect.h) {
      continue;
    }
    if (h.rect.w * h.rect.h < area) {
      area = h.rect.w * h.rect.h;
      best = h.id;
    }
  }
  return best;
}
