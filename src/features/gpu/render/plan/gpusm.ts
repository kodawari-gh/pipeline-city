// The trees and wires of the main die of each GPU tier: the SM of each engine and the cards made of them (gpuplans.ts places them).

import * as cpufloor from '@/features/cpu/render/core/cpufloor';
import type { GpuBlockKind, GpuLinkKind, GpuPlanInput } from './gpuplan';

type K = GpuBlockKind;
type Opt = Partial<cpufloor.Spec<K>> & { label: string; f?: number; px?: number };

export const leaf = (id: string, kind: K, o: Opt): cpufloor.Node<K> => cpufloor.leaf<K>(id, kind, o);

const row = (kids: cpufloor.Node<K>[], f: number): cpufloor.Split<K> => cpufloor.row<K>(kids, { f });
const col = (kids: cpufloor.Node<K>[], f: number): cpufloor.Split<K> => cpufloor.col<K>(kids, { f });

type W = [id: string, kind: GpuLinkKind, from: string, to: string, lanes?: 1 | 2 | 3 | 4];
const wires = (a: W[]): cpufloor.WireSpec<GpuLinkKind>[] =>
  a.map(([id, kind, from, to, lanes]) => ({ id, kind, from, to, ...(lanes === undefined ? {} : { lanes }) }));

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

interface Built {
  tree: cpufloor.Split<K>;
  specs: W[];
  /** The block the launch registers feed, and the block that leaves the SM towards the card memory. */ entry: string;
  exit: string;
}

/** gpu1: the front end is a column (the program counter, the fetch, the decoder) like the CPU's IF and ID stages: wide blocks, not tall empty ones. */
function simdFront(): cpufloor.Node<K> {
  return col(
    [
      leaf('pc', 'pc', { label: 'PC', sub: 'program counter', f: 34 }),
      leaf('fetch', 'fetch', { label: 'FETCH', sub: 'reads the kernel', f: 31 }),
      leaf('decode', 'decode', { label: 'DECODE', sub: 'op, vregs, imm', f: 35 }),
    ],
    36,
  );
}

/** gpu1: two bands on the left, the way the data goes (the front end and the registers above, the lanes under them), the bank arbiter and the banks, the way out to the card memory, in the east. */
function simdTree(i: GpuPlanInput): cpufloor.Split<K> {
  const { lanes } = i;
  const regs = leaf('regs', 'regfile', {
    label: 'VECTOR REGISTERS',
    sub: `8 x ${lanes} lanes`,
    shape: [lanes, 8],
    f: 64,
  });
  const upper = row([simdFront(), regs], 50);
  const lower = col(
    [
      leaf('lanes', 'lanes', { label: 'LANE ALUs', sub: plural(lanes, 'lane'), cells: lanes, f: 60 }),
      leaf('mask', 'mask', { label: 'EXEC MASK', sub: 'stack 8 deep', shape: [lanes, 1], f: 24 }),
    ],
    50,
  );
  return row(
    [
      col([upper, lower], 76),
      leaf('arb', 'arbiter', { label: 'BANK ARB', sub: plural(i.banks, 'bank'), f: 8 }),
      leaf('banks', 'banks', { label: 'BANKS', shape: [1, i.banks], f: 16 }),
    ],
    1,
  );
}

/** gpu1: one unpipelined unit, one bank, no coalescer, no cache. */
function simdSm(i: GpuPlanInput): Built {
  const specs: W[] = [
    ['pc-fetch', 'control', 'pc', 'fetch', 1],
    ['fetch-decode', 'control', 'fetch', 'decode', 2],
    ['decode-regs', 'control', 'decode', 'regs', 2],
    ['regs-lanes', 'data', 'regs', 'lanes', 3],
    ['mask-lanes', 'control', 'mask', 'lanes', 1],
    ['lanes-arb', 'mem', 'lanes', 'arb', 3],
    ['arb-banks', 'mem', 'arb', 'banks', 2],
  ];
  return { tree: simdTree(i), specs, entry: 'pc', exit: 'banks' };
}

/** The part of an SM every warp engine shares: warps, scoreboard scheduler, registers, lanes and the coalescing memory path. `p` prefixes the ids. */
function warpParts(i: GpuPlanInput, p: string) {
  const lanes = i.lanes / i.sms,
    id = (s: string) => p + s;
  const lanesCol = col(
    [
      leaf(id('lanes'), 'lanes', { label: 'LANE ALUs', sub: plural(lanes, 'lane'), cells: lanes, f: 60 }),
      leaf(id('mask'), 'mask', { label: 'EXEC MASKS', sub: 'one per warp', shape: [Math.min(lanes, 16), 1], f: 24 }),
    ],
    12,
  );
  const specs: W[] = [
    [id('fetch-decode'), 'control', id('fetch'), id('decode'), 2],
    [id('decode-sched'), 'control', id('decode'), id('sched'), 2],
    [id('sched-regs'), 'control', id('sched'), id('regs'), 2],
    [id('regs-lanes'), 'data', id('regs'), id('lanes'), 3],
    [id('mask-lanes'), 'control', id('mask'), id('lanes'), 1],
    [id('lanes-coal'), 'mem', id('lanes'), id('coal'), 3],
    [id('coal-arb'), 'mem', id('coal'), id('arb'), 2],
  ];
  return {
    id,
    fetch: leaf(id('fetch'), 'fetch', { label: 'FETCH', sub: 'one a cycle', f: 8 }),
    decode: leaf(id('decode'), 'decode', { label: 'DECODE', sub: 'op, vregs, imm', f: 9 }),
    sched: leaf(id('sched'), 'sched', {
      label: 'SCHEDULER',
      sub: 'scoreboard · round robin',
      shape: [8, i.warps],
      f: 11,
    }),
    regs: leaf(id('regs'), 'regfile', {
      label: 'VECTOR REGISTERS',
      sub: `8 x ${lanes} lanes`,
      shape: [lanes, 8],
      f: 11,
    }),
    lanesCol,
    coal: leaf(id('coal'), 'coalescer', { label: 'COALESCER', sub: `${i.lineWords}-word lines`, f: 6 }),
    specs,
  };
}

/** gpu2: warps sit under the front end, the banks are a column of their own. */
function bankedSm(i: GpuPlanInput, parts: ReturnType<typeof warpParts>): Built {
  const { id, fetch, decode, sched, regs, lanesCol, coal, specs } = parts;
  const warps = leaf(id('warps'), 'warps', {
    label: 'WARPS',
    sub: 'pc · mask · stack each',
    shape: [i.warps, 1],
    f: 40,
  });
  specs.push(
    [id('sched-warps'), 'control', id('sched'), id('warps'), 2],
    [id('arb-banks'), 'mem', id('arb'), id('banks'), 2],
  );
  const front = col([row([fetch, decode, sched], 40), warps], 56);
  const upper = row([front, { ...regs, f: 44 }], 50);
  const lower = row(
    [
      { ...lanesCol, f: 70 },
      { ...coal, f: 30 },
    ],
    50,
  );
  const tree = row(
    [
      col([upper, lower], 74),
      leaf(id('arb'), 'arbiter', { label: 'BANK ARB', sub: plural(i.banks, 'bank'), f: 10 }),
      leaf(id('banks'), 'banks', { label: 'BANKS', shape: [1, i.banks], f: 16 }),
    ],
    1,
  );
  return { tree, specs, entry: id('fetch'), exit: id('banks') };
}

/** gpu3: warps are a column of their own, the banks sit in the arbiter, an L1 leaves the SM. */
function cachedSm(i: GpuPlanInput, parts: ReturnType<typeof warpParts>): Built {
  const { id, fetch, decode, sched, regs, lanesCol, coal, specs } = parts;
  const warps = leaf(id('warps'), 'warps', { label: 'WARPS', sub: 'pc · mask · stack', shape: [i.warps, 1], f: 8 });
  specs.push(
    [id('sched-warps'), 'control', id('sched'), id('warps'), 2],
    [id('arb-l1'), 'mem', id('arb'), id('l1'), 2],
  );
  const lower = row(
    [
      { ...regs, f: 30 },
      { ...lanesCol, f: 50 },
      { ...coal, f: 20 },
    ],
    66,
  );
  const tree = row(
    [
      col([row([fetch, decode, sched, warps], 34), lower], 72),
      leaf(id('arb'), 'arbiter', { label: 'BANK ARB', sub: plural(i.banks, 'bank'), shape: [1, i.banks], f: 12 }),
      leaf(id('l1'), 'l1', { label: 'L1', sub: `${i.l1Lines} lines`, cells: i.l1Lines, f: 16 }),
    ],
    1,
  );
  return { tree, specs, entry: id('fetch'), exit: id('l1') };
}

/** An SM framed with its title: `k` numbers its frame, `label` and the counts name it. */
function framed(
  sm: Built,
  k: number,
  of: { label: string; warps: number; lanes: number; f: number },
): cpufloor.Node<K> {
  const frame = {
    id: `sm${k}`,
    kind: 'sm' as const,
    label: of.label,
    sub: `${plural(of.warps, 'warp')} · ${plural(of.lanes, 'lane')}`,
  };
  return { ...sm.tree, frame, pad: 8, title: 22, f: of.f };
}

/** The wires of an SM: the launch into it, its own, and its way out to `to`. */
const smWires = (sm: Built, to: string, lanes: 2 | 3): W[] => [
  [`launch-${sm.entry}`, 'launch', 'launch', sm.entry, 1],
  ...sm.specs,
  [`${sm.exit}-${to}`, 'mem', sm.exit, to, lanes],
];

interface Die {
  tree: cpufloor.Node<K>;
  specs: cpufloor.WireSpec<GpuLinkKind>[];
}

/** The one SM is framed like each SM of a multi-SM card (id `sm0`; its blocks keep their plain ids). */
function oneSmDie(i: GpuPlanInput, west: cpufloor.Node<K>, launch: W): Die {
  const sm = i.kind === 'simd' ? simdSm(i) : bankedSm(i, warpParts(i, ''));
  const frame = framed(sm, 0, {
    label: i.kind === 'simd' ? 'SIMD UNIT' : 'SM 0',
    warps: i.warps,
    lanes: i.lanes,
    f: 90,
  });
  return { tree: row([west, frame], 1), specs: wires([launch, ...smWires(sm, 'dram', 3)]) };
}

function multiSmDie(i: GpuPlanInput, west: cpufloor.Node<K>, launch: W): Die {
  const frames: cpufloor.Node<K>[] = [];
  const specs: W[] = [launch];
  for (let k = 0; k < i.sms; k++) {
    const sm = cachedSm(i, warpParts(i, `sm${k}.`));
    frames.push(framed(sm, k, { label: `SM ${k}`, warps: i.warps, lanes: i.lanes / i.sms, f: 1 }));
    specs.push(...smWires(sm, 'l2', 2));
  }
  specs.push(['l2-dram', 'mem', 'l2', 'dram', 3]);
  const l2 = leaf('l2', 'l2', { label: 'L2', sub: `shared · ${i.l2Lines} lines`, cells: i.l2Lines, f: 17 });
  return { tree: row([west, col(frames, 76), l2], 1), specs: wires(specs) };
}

/** The main die's tree (the card memory is a die of its own: `gpuPlan` places it) and every wire, the ones to the memory too. */
export function mainDie(i: GpuPlanInput): Die {
  const west = col(
    [
      leaf('pcie', 'pcie', { label: 'PCIe', sub: 'host link', f: 1 }),
      leaf('launch', 'launch', { label: 'LAUNCH', sub: 'regs · command', f: 1 }),
    ],
    7,
  );
  const launch: W = ['pcie-launch', 'launch', 'pcie', 'launch', 2];
  return i.sms === 1 ? oneSmDie(i, west, launch) : multiSmDie(i, west, launch);
}
