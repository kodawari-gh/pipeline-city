// The in-order engine's floorplan (unpipelined, the pipelined in-order core and the dual-issue one; see cpuplans.ts).

import type { PlanInput } from './cpuplan';
import * as cpufloor from './cpufloor';
import {
  PC_LOOP,
  cacheLinks,
  coreColumn,
  coverOf,
  dataBlocks,
  fetchLink,
  icache,
  predictor,
  sizesOf,
  tlbLinks,
} from './plancore';
import { edgeLinks, frame, links } from './planring';
import type { Cover, Engine, Fit, L, Sizes } from './plantypes';

/** What shapes the in-order floorplan. */
interface Shape extends Sizes {
  /** One instruction at a time: no pipeline registers, a sequencer. */
  un: boolean;
  /** Dual issue. */
  two: boolean;
  fwd: boolean;
}

const shapeOf = (i: PlanInput): Shape => ({
  ...sizesOf(i),
  un: i.arch === 'unpipelined',
  two: i.arch === 'inorder2',
  fwd: i.forwarding ?? true,
});

const latch = (k: number, name: string): cpufloor.Node => cpufloor.leaf(`lat${k}`, 'latch', { label: name, px: 30 });

/** IF: the next PC, the PC and the fetch, under the predictor when the core is pipelined. */
function fetchColumn(s: Shape): cpufloor.Node[] {
  const { un, two } = s;
  return [
    ...(un ? [] : [predictor(s, 1.5)]),
    cpufloor.row(
      [
        cpufloor.leaf('npc', 'nextpc', { label: 'NEXT PC', shape: [32, 1] }),
        cpufloor.leaf('pcadd', 'pcadd', { label: 'PC + 4', shape: [32, 1] }),
      ],
      { px: un ? 64 : 52 },
    ),
    cpufloor.leaf('pc', 'pc', { label: 'PC', shape: [32, 1], px: un ? 60 : 50 }),
    cpufloor.leaf('fetch', 'fetch', {
      label: two ? 'FETCH × 2' : 'FETCH',
      sub: s.icLines > 0 ? 'reads the I-cache' : 'reads RAM',
      shape: [32, 1],
      f: 1,
    }),
  ];
}

const imm = (px: number): cpufloor.Node => cpufloor.leaf('imm', 'imm', { label: 'IMMEDIATE', shape: [32, 1], px });

const hazard = (fwd: boolean, px: number): cpufloor.Node =>
  cpufloor.leaf('hz', 'hazard', { label: 'HAZARD', sub: fwd ? 'load-use stall' : 'waits for write back', px });

/** ID of a dual-issue core: the pairing logic over two decoders. */
function dualDecode(fwd: boolean): cpufloor.Node[] {
  return [
    hazard(fwd, 56),
    imm(46),
    cpufloor.leaf('bundle', 'bundle', { label: 'PAIR / ISSUE', sub: 'one bundle a cycle', px: 52 }),
    cpufloor.row(
      [
        cpufloor.leaf('dec0', 'decode', { label: 'DECODE A', lane: 0, shape: [8, 4] }),
        cpufloor.leaf('dec1', 'decode', { label: 'DECODE B', lane: 1, shape: [8, 4] }),
      ],
      { f: 1 },
    ),
  ];
}

function decodeColumn({ un, two, fwd }: Shape): cpufloor.Node[] {
  if (two) {
    return dualDecode(fwd);
  }
  const decoder = cpufloor.leaf('dec', 'decode', {
    label: 'DECODER',
    sub: 'opcode to control',
    shape: [8, 4],
    f: 1,
  });
  return un ? [imm(70), decoder] : [hazard(fwd, 60), imm(50), decoder];
}

function alus(two: boolean): cpufloor.Node[] {
  const sub = 'add · logic · shift · mul';
  if (two) {
    return [
      cpufloor.leaf('alu0', 'alu', { label: 'ALU A', sub, lane: 0, shape: [32, 1], f: 1 }),
      cpufloor.leaf('alu1', 'alu', { label: 'ALU B', lane: 1, shape: [32, 1], f: 1 }),
    ];
  }
  return [cpufloor.leaf('alu', 'alu', { label: 'ALU', sub, shape: [32, 1], f: 1 })];
}

function executeColumn({ un, two, fwd }: Shape): cpufloor.Node[] {
  const bypass = cpufloor.leaf('fwd', 'forward', { label: 'FORWARD', sub: 'bypass A / B', px: 56 });
  return [
    cpufloor.leaf('br', 'branch', { label: 'BRANCH', sub: 'compare · target', px: un ? 70 : 64 }),
    ...(!un && fwd ? [bypass] : []),
    ...alus(two),
  ];
}

const memoryColumn = (): cpufloor.Node[] => [
  cpufloor.leaf('dev', 'mmio', { label: 'DEVICE?', sub: 'skips the cache', px: 64 }),
  cpufloor.leaf('lsu', 'lsu', { label: 'LOAD / STORE', sub: 'address · align', shape: [32, 1], f: 1 }),
];

const writeBackColumn = (two: boolean): cpufloor.Node[] => [
  cpufloor.leaf('wb', 'wb', {
    label: 'WRITE BACK',
    sub: two ? 'two write ports' : 'result mux',
    shape: [32, 1],
    f: 1,
  }),
];

type Weights = [number, number, number, number, number];

/** The five stage columns, with the pipeline registers between them when the core is pipelined. */
function stageRow(s: Shape): cpufloor.Split {
  const [wIf, wId, wEx, wMem, wWb]: Weights = s.un ? [1, 1, 1, 1, 0.8] : [1.3, 1.1, 1.2, 1, 0.7];
  const latches = (k: number, name: string): cpufloor.Node[] => (s.un ? [] : [latch(k, name)]);
  return cpufloor.row(
    [
      frame(['if', 'IF · FETCH', 0], fetchColumn(s), wIf),
      ...latches(0, 'IF/ID'),
      frame(['id', 'ID · DECODE', 1], decodeColumn(s), wId),
      ...latches(1, 'ID/EX'),
      frame(['ex', 'EX · EXECUTE', 2], executeColumn(s), wEx),
      ...latches(2, 'EX/MEM'),
      frame(['mem', 'MEM · MEMORY', 3], memoryColumn(), wMem),
      ...latches(3, 'MEM/WB'),
      frame(['wbf', 'WB · WRITE BACK', 4], writeBackColumn(s.two), wWb),
    ],
    { f: 52 },
  );
}

/** The south row: the I-cache, the register file under the columns that read and write it, and the data side. */
function southRow(s: Shape, cover: Cover): cpufloor.Node {
  const [afterIc, last]: [number, number] = s.un ? [1, 2] : [2, 5];
  return cpufloor.row(
    [
      ...icache(s, s.un ? cover(0, 0) : cover(0, 1)),
      cpufloor.leaf('rf', 'regfile', {
        label: 'REGISTER FILE',
        cells: 16,
        sub: s.two ? '4 read · 2 write' : '2 read · 1 write',
        px: cover(s.icLines > 0 ? afterIc : 0, last),
      }),
      ...dataBlocks(s),
    ],
    { f: 31 },
  );
}

/** The data path of the unpipelined core, under its sequencer. */
const UNPIPELINED: L[] = [
  ['fetch-dec', 'data', 'fetch', 'dec', 2, 'instruction'],
  ['fetch-imm', 'data', 'fetch', 'imm', 1],
  ['dec-alu', 'data', 'dec', 'alu', 2],
  ['imm-alu', 'data', 'imm', 'alu', 1],
  ['dec-br', 'data', 'dec', 'br', 1],
  ['alu-lsu', 'data', 'alu', 'lsu', 2],
  ['lsu-dev', 'control', 'lsu', 'dev', 1],
  ['lsu-wb', 'data', 'lsu', 'wb', 2],
  ['br-npc', 'flush', 'br', 'npc', 1, 'branch target'],
  ['seq-dec', 'control', 'seq', 'dec', 1, 'phase'],
];

/** The data path through the pipeline registers that every pipelined core has. */
const LATCHED: L[] = [
  ['if-l0', 'data', 'fetch', 'lat0', 2],
  ['pc-l0', 'data', 'pc', 'lat0', 1],
  ['l0-hz', 'data', 'lat0', 'hz', 1],
  ['l0-imm', 'data', 'lat0', 'imm', 2],
  ['imm-l1', 'data', 'imm', 'lat1', 1],
  ['rf-l1', 'data', 'rf', 'lat1', 2, 'operands'],
  ['l1-br', 'data', 'lat1', 'br', 1],
  ['l2-lsu', 'data', 'lat2', 'lsu', 2],
  ['l2-dev', 'data', 'lat2', 'dev', 1],
  ['lsu-l3', 'data', 'lsu', 'lat3', 2],
  ['l3-wb', 'data', 'lat3', 'wb', 2],
  ['bp-npc', 'control', 'bp', 'npc', 1, 'predicted target'],
  ['br-bp', 'control', 'br', 'bp', 1, 'learn'],
  ['br-npc', 'flush', 'br', 'npc', 1, 'redirect · squash'],
];

/** Decode and execute of a dual-issue core. */
const DUAL: L[] = [
  ['l0-dec0', 'data', 'lat0', 'dec0', 2],
  ['l0-dec1', 'data', 'lat0', 'dec1', 2],
  ['bundle-dec0', 'control', 'bundle', 'dec0', 1],
  ['bundle-dec1', 'control', 'bundle', 'dec1', 1],
  ['dec0-l1', 'data', 'dec0', 'lat1', 2],
  ['dec1-l1', 'data', 'dec1', 'lat1', 2],
  ['l1-alu0', 'data', 'lat1', 'alu0', 2],
  ['l1-alu1', 'data', 'lat1', 'alu1', 2],
  ['alu0-l2', 'data', 'alu0', 'lat2', 2],
  ['alu1-l2', 'data', 'alu1', 'lat2', 2],
];

/** Decode and execute of a single-issue core. */
const SINGLE: L[] = [
  ['l0-dec', 'data', 'lat0', 'dec', 2],
  ['dec-l1', 'data', 'dec', 'lat1', 2],
  ['l1-alu', 'data', 'lat1', 'alu', 2],
  ['alu-l2', 'data', 'alu', 'lat2', 2],
];

/** The bypass network into the first ALU. */
const forwardLinks = (alu: string): L[] => [
  ['l1-fwd', 'data', 'lat1', 'fwd', 2],
  ['fwd-a', 'forward', 'lat2', 'fwd', 2, 'forward'],
  ['fwd-b', 'forward', 'lat3', 'fwd', 2],
  ['fwd-alu', 'data', 'fwd', alu, 2],
];

const pipelinedLinks = ({ two, fwd }: Shape): L[] => [
  ...LATCHED,
  ...(two ? DUAL : SINGLE),
  ...(fwd ? forwardLinks(two ? 'alu0' : 'alu') : []),
];

/** Every wire of the core, in the order the router takes them. */
function wires(s: Shape): L[] {
  const decoders = s.two ? ['dec0', 'dec1'] : ['dec'];
  return [
    ...PC_LOOP,
    fetchLink(s),
    ...(s.un ? UNPIPELINED : pipelinedLinks(s)),
    ...decoders.map((d): L => [`${d}-rf`, 'data', d, 'rf', 2, 'read']),
    ['wb-rf', 'data', 'wb', 'rf', 2, 'write'],
    // memory
    ['lsu-dc', 'data', 'lsu', 'dc', 2, undefined, true],
    ['dev-fab', 'mmio', 'dev', 'fabric', 2, 'device access'],
    ...tlbLinks(s),
    ...cacheLinks(s),
    ...edgeLinks(['if', 'id', 'ex', 'mem', 'wbf'], 'npc', 'fetch'),
  ];
}

export function pipeline(i: PlanInput, { cw, tile }: Fit): Engine {
  const s = shapeOf(i);
  const stages = stageRow(s);
  const sequencer = cpufloor.leaf('seq', 'control', {
    label: 'SEQUENCER',
    cells: 5,
    sub: 'one instruction at a time · five phases',
    px: 70,
  });
  const rows = [...(s.un ? [sequencer] : []), stages, southRow(s, coverOf(cw, stages.kids))];
  return { tree: coreColumn(rows, s, tile), specs: links(wires(s)) };
}
