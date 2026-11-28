// What both CPU engine floorplans share inside the core (see cpuplans.ts): the memory system's sizes, its blocks and its links.

import type { PlanInput } from './cpuplan';
import * as cpufloor from './cpufloor';
import { fabric } from './planring';
import type { Cover, L, Sizes } from './plantypes';

export const sizesOf = (i: PlanInput): Sizes => ({
  lines: i.cacheLines ?? 8,
  ways: i.ways ?? 1,
  icLines: i.icacheLines ?? 0,
  l2Lines: i.l2Lines ?? 0,
  tlb: i.tlbEntries ?? 0,
  predEntries: i.predEntries ?? 64,
  predBits: i.predBits ?? 1,
});

/** The cover of the stage columns `kids` in a core `cw` wide. */
export function coverOf(cw: number, kids: cpufloor.Node[]): Cover {
  const sp = cpufloor.spans(cw, kids, cpufloor.GAP);
  return (a, b) => {
    const [from = 0] = sp[a] ?? [];
    const [at = 0, w = 0] = sp[b] ?? [];
    return at + w - from;
  };
}

const cacheSub = (lines: number, ways: number): string => `${lines} lines${ways > 1 ? ` · ${ways}-way` : ''}`;

export const predictor = ({ predEntries, predBits }: Sizes, f: number): cpufloor.Node =>
  cpufloor.leaf('bp', 'predictor', {
    label: 'BRANCH PREDICTOR',
    cells: predEntries,
    sub: `${predEntries} x ${predBits}-bit`,
    f,
  });

/** The I-cache, `px` wide, when the core has one. */
export const icache = ({ icLines }: Sizes, px: number): cpufloor.Node[] =>
  icLines > 0
    ? [cpufloor.leaf('ic', 'icache', { label: 'I-CACHE', cells: icLines, sub: cacheSub(icLines, 1), px })]
    : [];

/** The east end of the south row: the TLB, when the core has one, and the D-cache. */
export const dataBlocks = ({ tlb, lines, ways }: Sizes): cpufloor.Node[] => [
  ...(tlb > 0
    ? [cpufloor.leaf('tlb', 'tlb', { label: 'TLB', cells: tlb, sub: `${tlb} entries · virtual to physical`, f: 0.55 })]
    : []),
  cpufloor.leaf('dc', 'dcache', { label: 'D-CACHE', cells: lines, sub: cacheSub(lines, ways), f: 1 }),
];

/** The core column: its rows, then the L2 and the system bus when the core stands alone. */
export function coreColumn(rows: cpufloor.Node[], { l2Lines }: Sizes, tile: boolean): cpufloor.Node {
  const sub = `${l2Lines} lines · shared by both L1s`;
  const l2 = cpufloor.leaf('l2', 'l2', { label: 'L2 CACHE', cells: l2Lines, sub, px: 92 });
  return cpufloor.col([...rows, ...(l2Lines > 0 && !tile ? [l2] : []), ...(tile ? [] : [fabric()])], {
    f: 1,
    zone: 'core',
  });
}

/** The next-PC loop of both engines, and the PC into the fetch. */
export const PC_LOOP: L[] = [
  ['pc-pcadd', 'data', 'pc', 'pcadd', 1],
  ['pcadd-npc', 'data', 'pcadd', 'npc', 1],
  ['npc-pc', 'data', 'npc', 'pc', 1],
  ['pc-fetch', 'data', 'pc', 'fetch', 1],
];

/** The instruction fetch: from the I-cache, else from the L2 or RAM. */
export function fetchLink({ icLines, l2Lines }: Sizes): L {
  const below = l2Lines > 0 ? 'l2' : 'fabric';
  return icLines > 0
    ? ['fetch-ic', 'data', 'fetch', 'ic', 2, 'instruction fetch', true]
    : ['fetch-mem', 'mem', 'fetch', below, 3, 'instruction fetch (uncached)'];
}

/** The MMU: loads, stores and instruction fetches are translated, and a TLB miss walks the page table through the L2 and RAM. */
export function tlbLinks({ tlb, l2Lines }: Sizes): L[] {
  if (tlb <= 0) {
    return [];
  }
  return [
    ['lsu-tlb', 'control', 'lsu', 'tlb', 1, 'translate'],
    ['fetch-tlb', 'control', 'fetch', 'tlb', 1, 'translate'],
    ['tlb-walk', 'mem', 'tlb', l2Lines > 0 ? 'l2' : 'fabric', 3, 'page walk'],
  ];
}

const twoWay = (id: string, from: string, to: string): L => [id, 'mem', from, to, 3, undefined, true];

/** The caches down to the system bus, through the L2 when there is one. */
export function cacheLinks({ icLines, l2Lines }: Sizes): L[] {
  const l2 = l2Lines > 0;
  const below = l2 ? 'l2' : 'fabric';
  const tag = l2 ? 'l2' : 'fab';
  return [
    twoWay(`dc-${tag}`, 'dc', below),
    ...(l2 ? [twoWay('l2-fab', 'l2', 'fabric')] : []),
    ...(icLines > 0 ? [twoWay(`ic-${tag}`, 'ic', below)] : []),
  ];
}
