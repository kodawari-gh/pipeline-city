// The floorplan of the secure module (see tpmplan.ts for the data model, die/cpufloor.ts for the layout engine and the router). The link to the
// chipset is in the west, the six registers next to it; the sequencer sits under the registers and drives the engines in the middle column (the hash,
// the quote engine, the sealed storage); the bus master and the range guard are in the east, where the module meets the memory bus.

import type { Rect } from '../../cpu/render/core/cpuplan';
import * as cpufloor from '../../cpu/render/core/cpufloor';
import type { TpmBlock, TpmBlockKind, TpmLinkKind, TpmPlan, TpmPlanInput } from './tpmplan';

/** Margins round the blocks: the bond pads run in them, and the south one carries the title and the legend. */
export const DIE_MARGIN = { x: 24, top: 24, bottom: 40 };
/** The die has the shape of its package, a TSSOP-28 (9.7 x 4.4 mm): wide and short, so the floorplan fills the chip and no bare package shows round it (tpmlayout.ts). */
export const TPM_DIE = { w: 1500, h: 680 };

type K = TpmBlockKind;
type N = cpufloor.Node<K>;
type Opt = Partial<cpufloor.Spec<K>> & { f?: number; px?: number };
/** A block of the die; each block is the only one of its kind, so the kind is its id too. */
const L = (kind: K, label: string, o: Opt = {}): N => cpufloor.leaf<K>(kind, kind, { label, ...o });

type W = [id: string, kind: TpmLinkKind, from: string, to: string, lanes?: 1 | 2 | 3 | 4];
const wires = (a: W[]): cpufloor.WireSpec<TpmLinkKind>[] =>
  a.map(([id, kind, from, to, lanes]) => ({ id, kind, from, to, ...(lanes ? { lanes } : {}) }));

function build(i: TpmPlanInput): { tree: N; specs: cpufloor.WireSpec<TpmLinkKind>[] } {
  const tree = cpufloor.row<K>(
    [
      L('lpc', 'LPC LINK', { sub: 'header to the chipset', f: 11 }),
      cpufloor.col<K>(
        [
          L('regs', 'REGISTERS', { sub: 'what the CPU reads and writes', f: 70 }),
          L('seq', 'SEQUENCER', { sub: 'one command at a time', f: 30 }),
        ],
        { f: 18 },
      ),
      cpufloor.col<K>(
        [
          L('hash', 'HASH ENGINE', {
            sub: i.hashStages > 1 ? `serial round, ${i.hashStages} ticks a word` : 'one tick a word',
            f: 40,
          }),
          L('quote', 'QUOTE ENGINE', {
            sub: `${i.quoteRounds} signing round${i.quoteRounds === 1 ? '' : 's'}`,
            f: 22,
          }),
          L('vault', 'SEALED STORAGE', { sub: 'survives a reset', f: 38 }),
        ],
        { f: 38 },
      ),
      cpufloor.col<K>(
        [
          L('ramport', 'BUS MASTER', { sub: 'reads RAM for a measure', f: 42 }),
          L('guard', 'RANGE GUARD', { sub: 'protected mode', f: 58 }),
        ],
        { f: 33 },
      ),
    ],
    { f: 1 },
  );
  const specs: W[] = [
    ['lpc-regs', 'host', 'lpc', 'regs', 2],
    ['regs-seq', 'control', 'regs', 'seq', 2],
    ['seq-hash', 'control', 'seq', 'hash', 1],
    ['seq-quote', 'control', 'seq', 'quote', 1],
    ['seq-vault', 'control', 'seq', 'vault', 1],
    ['seq-guard', 'control', 'seq', 'guard', 1],
    ['regs-hash', 'data', 'regs', 'hash', 2],
    ['regs-quote', 'data', 'regs', 'quote', 2],
    ['regs-vault', 'data', 'regs', 'vault', 2],
    ['hash-ram', 'mem', 'hash', 'ramport', 2],
    ['ram-guard', 'mem', 'ramport', 'guard', 2],
  ];
  return { tree, specs: wires(specs) };
}

function make(s: cpufloor.Spec<K>, r: Rect): TpmBlock {
  const b: TpmBlock = { id: s.id, kind: s.kind, label: s.label, rect: { ...r } };
  if (s.sub !== undefined && s.sub !== '') {
    b.sub = s.sub;
  }
  return b;
}

const cache = new Map<string, TpmPlan>();

/** The floorplan of a module (cached by its input). */
export function tpmPlan(i: TpmPlanInput, size: { w: number; h: number } = TPM_DIE): TpmPlan {
  const key = JSON.stringify([i, size]);
  const hit = cache.get(key);
  if (hit) {
    return hit;
  }
  const die = { x: 0, y: 0, w: size.w, h: size.h };
  const { tree, specs } = build(i);
  const blocks: TpmBlock[] = [];
  const M = DIE_MARGIN;
  cpufloor.placeTree<K, TpmBlock>(
    tree,
    { x: M.x, y: M.top, w: size.w - 2 * M.x, h: size.h - M.top - M.bottom },
    { out: blocks, mk: (s, r) => make(s, r) },
  );
  const plan: TpmPlan = { input: i, die, blocks, links: cpufloor.routeWires({ die, blocks, specs, tag: 'tpmplan' }) };
  cache.set(key, plan);
  return plan;
}
