/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
import { Graphics } from 'pixi.js';
import { label, mix } from '@/core/render/ink';
import type { Theme } from '@/core/render/theme';
import * as dieart from '../../cpu/render/die/dieart';
import type { GpuBlock, GpuBlockKind, GpuLink, GpuLinkKind, GpuPlan } from './plan/gpuplan';
import { gpuGlyph, gpuGlyphArea } from './glyph';
import { DIE_MARGIN, gpuCells } from './plan/gpuplans';

// The static art of a GPU card's die, drawn from a `GpuPlan` in the CPU die's style (die/dieart.ts, docs/DIE.md): macro blocks tinted in their
// kind's colour with a rim line, dense cell arrays, trace bundles ending in solder pads, bond pads on the host edge, names and second lines.
// Two parts so the far view stays cheap: `gpuFar` (floor, SM frames, blocks, pads) and `gpuNear` (traces, cells, names), shown by zoom.

type Key = 'alu' | 'mul' | 'ld' | 'st' | 'br' | 'bad' | 'mute';

/** The accent of each block kind (the theme token it is drawn with; the CPU die's colours: fetch cyan, memory amber, registers green). */
export const GPU_KIND_COLOR: Record<GpuBlockKind, Key> = {
  pcie: 'alu',
  launch: 'br',
  pc: 'alu',
  fetch: 'alu',
  decode: 'alu',
  sched: 'mul',
  warps: 'mul',
  regfile: 'st',
  lanes: 'alu',
  mask: 'mul',
  coalescer: 'ld',
  arbiter: 'br',
  banks: 'ld',
  l1: 'ld',
  l2: 'ld',
  dram: 'ld',
  sm: 'mute',
};
export const GPU_LINK_COLOR: Record<GpuLinkKind, Key> = { data: 'alu', control: 'mute', mem: 'ld', launch: 'br' };

const ACCENT: Record<GpuPlan['input']['kind'], Key> = { simd: 'alu', warp: 'st', multi: 'mul' };

/** The accent of a card's die rim, by its microarchitecture (the CPU die's rim does the same by tier). */
export const gpuAccent = (T: Theme, plan: GpuPlan): string => T[ACCENT[plan.input.kind]];

/** The line under the die's name: what the card is made of. */
export function gpuTitle(plan: GpuPlan): string {
  const i = plan.input,
    lanes = `${i.lanes} lanes`;
  if (i.kind === 'simd') {
    return `SIMD UNIT · ${lanes} · ${i.banks} bank${i.banks === 1 ? '' : 's'}`;
  }
  if (i.kind === 'warp') {
    return `WARP SM · ${i.warps} warps · ${lanes}`;
  }
  return `${i.sms} SMs · ${i.warps} warps each · ${lanes} · L2`;
}

/** The legend of the colours (the instruction and block colours of the die). */
export const GPU_LEGEND: { text: string; key: Key }[] = [
  { text: 'ALU', key: 'alu' },
  { text: 'MEMORY', key: 'ld' },
  { text: 'REGISTERS', key: 'st' },
  { text: 'SCHEDULING', key: 'mul' },
  { text: 'CONTROL', key: 'br' },
];

/** How the GPU card is drawn: the CPU die's art (`planFar`, `planNear`) with the card's colours and symbols. */
const GPU_STYLE: dieart.PlanStyle<GpuBlock, GpuLink> = {
  color: (T, b) => T[GPU_KIND_COLOR[b.kind]],
  linkColor: (T, l) => T[GPU_LINK_COLOR[l.kind]],
  frame: (b) => b.kind === 'sm',
  symbol: (b) => gpuGlyphArea(b),
  draw: (g, b, { T, color: c, put }) => {
    gpuGlyph(g, b, { T, c, put });
  },
  cells: gpuCells,
};

/** The two dies' floors, the SM frames, the blocks, the bond pads round the edges and the pin-1 mark: the far view. The main die and the card memory are two chips (the gap between them is the board). */
export function gpuFar(g: Graphics, T: Theme, plan: GpuPlan): void {
  const D = plan.core,
    accent = gpuAccent(T, plan),
    floor = mix(T.die, '#000000', 0.25);
  g.roundRect(D.x, D.y, D.w, D.h, 6)
    .fill({ color: floor })
    .stroke({ width: 3, color: mix(T.line, accent, 0.6) });
  const Mm = plan.memory;
  g.roundRect(Mm.x, Mm.y, Mm.w, Mm.h, 6)
    .fill({ color: floor })
    .stroke({ width: 3, color: mix(T.line, T.ld, 0.6) });
  for (let x = Mm.x + DIE_MARGIN.x; x + 6 <= Mm.x + Mm.w - DIE_MARGIN.x; x += 12) {
    g.rect(x, Mm.y + 8, 6, 6);
    g.rect(x, Mm.y + Mm.h - 14, 6, 6);
  }
  g.fill({ color: T.pin, alpha: 0.7 });
  g.poly([Mm.x + 6, Mm.y + 6, Mm.x + 22, Mm.y + 6, Mm.x + 6, Mm.y + 22]).fill({ color: T.ld, alpha: 0.9 });
  // the bond pad ring in the margin (the CPU die's gold pads), the host edge in the link's colour
  const x0 = D.x + DIE_MARGIN.x,
    x1 = D.x + D.w - DIE_MARGIN.x,
    y0 = D.y + DIE_MARGIN.top,
    y1 = D.y + D.h - DIE_MARGIN.bottom;
  for (let x = x0; x + 6 <= x1; x += 12) {
    g.rect(x, D.y + 8, 6, 6);
    g.rect(x, D.y + D.h - 14, 6, 6);
  }
  for (let y = y0 + 12; y + 6 <= y1; y += 12) {
    g.rect(D.x + D.w - 14, y, 6, 6);
  }
  g.fill({ color: T.pin, alpha: 0.7 });
  g.poly([D.x + 6, D.y + 6, D.x + 22, D.y + 6, D.x + 6, D.y + 22]).fill({ color: accent, alpha: 0.9 });
  for (const b of plan.blocks) {
    if (b.kind === 'pcie') {
      const n = Math.floor((b.rect.h - 20) / 12);
      for (let k = 0; k < n; k++) {
        g.rect(D.x + 9, b.rect.y + 10 + k * 12, 6, 6);
      }
      g.fill({ color: T.alu, alpha: 0.8 });
    }
  }
  dieart.planFar(g, T, { blocks: plan.blocks, style: GPU_STYLE });
}

export type GpuArt = dieart.DieArt;

/** The traces of a link: one polyline per lane (the die's own bundle). */
export const gpuLaneLines = dieart.laneLines;

/** Traces, cell arrays, symbols and names of a plan, and the strip under the blocks. */
export function gpuNear(T: Theme, plan: GpuPlan): GpuArt {
  const art = dieart.planNear(T, plan, GPU_STYLE);
  // the strip under the blocks: the card's name, the colour legend, the revision (the CPU package's text, docs/DIE.md)
  const D = plan.core,
    sy = D.y + D.h - DIE_MARGIN.bottom + 15,
    { names } = art;
  names.addChild(label(gpuTitle(plan), D.x + DIE_MARGIN.x, sy, 13, T.mute, { weight: '700', a: 0.85 }));
  const legend = new Graphics();
  names.addChild(legend);
  let lx = D.x + D.w * 0.42;
  for (const e of GPU_LEGEND) {
    legend.roundRect(lx, sy - 4, 8, 8, 2).fill({ color: T[e.key] });
    names.addChild(label(e.text, lx + 13, sy, 9, T.mute, { a: 0.85 }));
    lx += 13 + e.text.length * 6.2 + 16;
  }
  return art;
}
