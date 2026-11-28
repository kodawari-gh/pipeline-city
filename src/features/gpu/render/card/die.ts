import * as pixi from 'pixi.js';
import { label } from '@/core/render/ink';
import type { Theme } from '@/core/render/theme';
import type { Rect } from '../../../board/render/layout/layout';
import { gpuFar, gpuNear } from '../gpuart';
import type * as gpulayout from '../gpulayout';
import type { GpuBlock } from '../plan/gpuplan';
import type { CardLayers, CardTexts } from './state';

// What is drawn once for a card: its die, the live texts of its link and memory, and where its memory parts are.

const MEM_KINDS = new Set<GpuBlock['kind']>(['dram', 'banks', 'l1', 'l2', 'regfile']);

/** The die at the card's offset: its floor and blocks drawn once, then the traces, cells and names the zoom brings in, then the live layers over them. */
export function buildDie(T: Theme, plan: gpulayout.GpuPlan): CardLayers & { art: pixi.Container } {
  const inner = new pixi.Container(),
    plate = new pixi.Graphics(),
    dyn = new pixi.Graphics();
  const art = new pixi.Container();
  art.position.set(plan.origin.x, plan.origin.y);
  gpuFar(plate, T, plan.die);
  const near = gpuNear(T, plan.die);
  art.addChild(plate, near.wires, near.cells);
  const glowG = new pixi.Graphics(),
    litG = new pixi.Graphics(),
    texts = new pixi.Container(),
    trailG = new pixi.Graphics(),
    packetG = new pixi.Graphics();
  const live = new pixi.Container();
  live.addChild(glowG, dyn, litG, texts, trailG, packetG);
  inner.addChild(art, live);
  const names = new pixi.Container(),
    subs = new pixi.Container();
  names.position.set(plan.origin.x, plan.origin.y);
  subs.position.set(plan.origin.x, plan.origin.y);
  names.addChild(near.names);
  subs.addChild(near.subs);
  inner.addChild(names, subs);
  const { wires, cells } = near;
  return { art, inner, dyn, glowG, litG, texts, trailG, packetG, wires, cells, names, subs };
}

/** The y of the first of `lines` text lines of `size` at the bottom of `r`. */
const low = (r: Rect, lines: number, size: number): number => r.y + r.h - 8 - lines * (size + 3);

/** The live texts of the host link and the card memory. */
export function buildTexts(T: Theme, plan: gpulayout.GpuPlan): CardTexts {
  const linkText = label('PCIe', plan.link.x + 7, low(plan.link, 1, 12), 12, T.mute, {
    head: true,
    a: 0.95,
    minPx: 4,
  });
  const ctrText = label('', plan.mem.x + plan.mem.w - 7, plan.mem.y + 30, 8, T.mute, {
    a: 0.9,
    minPx: 4,
    anchor: [1, 0.5],
  });
  const memText = label('', plan.mem.x + plan.mem.w - 7, plan.mem.y + 12, 10, T.ink, {
    head: true,
    a: 0.95,
    anchor: [1, 0.5],
    minPx: 4,
  });
  return { linkText, ctrText, memText };
}

/** The memory blocks of the die, moved into card coordinates. */
export function memPartsOf(plan: gpulayout.GpuPlan): GpuBlock[] {
  const parts: GpuBlock[] = [];
  for (const b of plan.die.blocks) {
    if (MEM_KINDS.has(b.kind)) {
      const { x, y, w, h } = b.rect;
      parts.push({ ...b, rect: { x: x + plan.origin.x, y: y + plan.origin.y, w, h } });
    }
  }
  return parts;
}
