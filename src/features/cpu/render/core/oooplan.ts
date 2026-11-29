// The out-of-order engine's floorplan (see cpuplans.ts).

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

/** What shapes the out-of-order floorplan. */
interface Shape extends Sizes {
  width: number;
  rob: number;
  sched: number;
  fq: number;
  commit: number;
}

function shapeOf(i: PlanInput): Shape {
  const width = i.width ?? 2;
  return {
    ...sizesOf(i),
    width,
    rob: i.robSize ?? 8,
    sched: i.schedSize ?? 6,
    fq: i.fetchQueue ?? 4,
    commit: i.commitWidth ?? width,
  };
}

/** IF: the predictor, the next PC, the PC and the fetch. */
function fetchColumn(s: Shape): cpufloor.Node[] {
  return [
    predictor(s, 1.4),
    cpufloor.row(
      [
        cpufloor.leaf('npc', 'nextpc', { label: 'NEXT PC', shape: [32, 1] }),
        cpufloor.leaf('pcadd', 'pcadd', { label: `PC + ${4 * s.width}`, shape: [32, 1] }),
      ],
      { px: 52 },
    ),
    cpufloor.leaf('pc', 'pc', { label: 'PC', shape: [32, 1], px: 46 }),
    cpufloor.leaf('fetch', 'fetch', {
      label: s.width > 1 ? `FETCH × ${s.width}` : 'FETCH',
      sub: s.icLines > 0 ? 'reads the I-cache' : 'reads RAM',
      shape: [32, 1],
      f: 1,
    }),
  ];
}

const decoder = (k: number): cpufloor.Node =>
  cpufloor.leaf(`dec${k}`, 'decode', {
    label: `DECODER ${String.fromCodePoint(65 + k)}`,
    lane: k,
    shape: [8, 4],
    f: 1,
  });

const decodeColumn = ({ width }: Shape): cpufloor.Node[] => [
  cpufloor.leaf('imm', 'imm', { label: 'IMMEDIATE', shape: [32, 1], px: 46 }),
  ...Array.from({ length: width }, (_, k) => decoder(k)),
];

const renameColumn = ({ width }: Shape): cpufloor.Node[] => [
  cpufloor.leaf('rat', 'rename', { label: 'RENAME TABLE', cells: 16, sub: 'register to producer', f: 1.3 }),
  cpufloor.leaf('disp', 'queue', { label: 'DISPATCH', sub: `${width} a cycle`, px: 64 }),
];

function executeColumn(): cpufloor.Node[] {
  const sub = 'add · logic · shift · branch';
  return [
    cpufloor.leaf('alu0', 'alu', { label: 'ALU 0', sub, unit: 'ALU0', shape: [32, 1], f: 1 }),
    cpufloor.leaf('alu1', 'alu', { label: 'ALU 1', sub, unit: 'ALU1', shape: [32, 1], f: 1 }),
    cpufloor.leaf('mul', 'mul', { label: 'MULTIPLIER', sub: '3 cycles', unit: 'MUL', shape: [32, 1], f: 1 }),
    cpufloor.leaf('lsu', 'lsu', {
      label: 'LOAD / STORE',
      sub: 'loads wait for older stores',
      unit: 'LSU',
      shape: [32, 1],
      f: 1.5,
    }),
  ];
}

/** The stage columns, from the fetch to the result bus. */
function stageRow(s: Shape): cpufloor.Split {
  const queue = { label: 'FETCH QUEUE', cells: s.fq, ring: true, sub: `${s.fq} slots`, f: 0.45 };
  const entries = `${s.sched} entries · oldest ready first`;
  return cpufloor.row(
    [
      frame(['if', 'IF · FETCH', 0], fetchColumn(s), 1.35),
      cpufloor.leaf('fq', 'queue', queue),
      frame(['dcf', 'ID · DECODE', 1], decodeColumn(s), 0.95),
      frame(['rnf', 'RENAME', 1], renameColumn(s), 1.05),
      cpufloor.leaf('sched', 'sched', { label: 'SCHEDULER', cells: s.sched, sub: entries, f: 1.1 }),
      frame(['exf', 'EXECUTE', 2], executeColumn(), 1.25),
      cpufloor.leaf('bus', 'resultbus', { label: 'RESULT BUS', px: 26 }),
    ],
    { f: 50 },
  );
}

/** The south row: the I-cache, the register file, the reorder buffer and the data side. */
function southRow(s: Shape, cover: Cover): cpufloor.Node {
  return cpufloor.row(
    [
      ...icache(s, cover(0, 1)),
      cpufloor.leaf('rf', 'regfile', {
        label: 'REGISTER FILE',
        cells: 16,
        sub: `${s.width} read · commit write`,
        px: s.icLines > 0 ? cover(2, 2) : cover(0, 2),
      }),
      cpufloor.leaf('rob', 'rob', {
        label: 'REORDER BUFFER',
        cells: s.rob,
        ring: true,
        sub: `${s.rob} entries · commit ${s.commit} a cycle`,
        px: cover(3, 4),
      }),
      ...dataBlocks(s),
    ],
    { f: 31 },
  );
}

/** The predicted next PC, and the fetch into its queue. */
const PREDICTED: L[] = [
  ['bp-npc', 'control', 'bp', 'npc', 1, 'predicted target'],
  ['fetch-fq', 'data', 'fetch', 'fq', 2],
];

/** From the fetch queue to the commit and the memory. */
const BACKEND: L[] = [
  ['fq-imm', 'data', 'fq', 'imm', 1],
  ['imm-disp', 'data', 'imm', 'disp', 1, 'immediate'],
  ['rat-disp', 'data', 'rat', 'disp', 2],
  ['disp-sched', 'data', 'disp', 'sched', 2, 'dispatch'],
  ['disp-rob', 'data', 'disp', 'rob', 2],
  ['bus-sched', 'wakeup', 'bus', 'sched', 1, 'wake up'],
  ['bus-rob', 'data', 'bus', 'rob', 2, 'result'],
  ['bus-npc', 'flush', 'bus', 'npc', 1, 'mispredict: squash'],
  ['bus-bp', 'control', 'bus', 'bp', 1, 'learn'],
  ['rob-rf', 'data', 'rob', 'rf', 2, 'commit'],
  ['lsu-dc', 'data', 'lsu', 'dc', 2, undefined, true],
  ['lsu-fab', 'mmio', 'lsu', 'fabric', 2, 'device access'],
];

/** One decode lane: in from the queue, out to the rename table and the register file. */
const laneLinks = (k: number): L[] => [
  [`fq-dec${k}`, 'data', 'fq', `dec${k}`, 2],
  [`dec${k}-rat`, 'data', `dec${k}`, 'rat', 2],
  [`dec${k}-rf`, 'data', `dec${k}`, 'rf', 2, k === 0 ? 'read' : undefined],
];

/** One execution unit: issued by the scheduler, answering on the result bus. */
const unitLinks = (u: string): L[] => [
  [`sched-${u}`, 'data', 'sched', u, 2, u === 'alu0' ? 'issue' : undefined],
  [`${u}-bus`, 'data', u, 'bus', 2],
];

/** Every wire of the core, in the order the router takes them. */
function wires(s: Shape): L[] {
  return [
    ...PC_LOOP,
    ...PREDICTED,
    fetchLink(s),
    ...BACKEND,
    ...tlbLinks(s),
    ...Array.from({ length: s.width }, (_, k) => laneLinks(k)).flat(),
    ...['alu0', 'alu1', 'mul', 'lsu'].flatMap((u) => unitLinks(u)),
    ...cacheLinks(s),
    ...edgeLinks(['if', 'dcf', 'rnf', 'sched', 'exf'], 'npc', 'fetch'),
  ];
}

export function outOfOrder(i: PlanInput, { cw, tile }: Fit): Engine {
  const s = shapeOf(i);
  const stages = stageRow(s);
  const rows = [stages, southRow(s, coverOf(cw, stages.kids))];
  return { tree: coreColumn(rows, s, tile), specs: links(wires(s)) };
}
