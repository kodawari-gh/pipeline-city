// What every CPU die floorplan shares (see cpuplans.ts): the die's usable area and its edge ring, the stage columns, and the blocks
// and links both engines use.
//
// Every die has the same edge ring, on the sides the package pins are (docs/render/board.md "Routing"): power and SVID in the north (the VRM's
// vcore stubs), the memory controller in the east (the DIMM bus), the clock and PCIe / NVMe / DMI in the south, USB, the display and the
// interrupt controller in the west. The core fills the middle, tiled edge to edge; blocks that talk to each other touch across a gutter.

import type { Rect } from './cpuplan';
import * as cpufloor from './cpufloor';
import type { L } from './plantypes';
import { DIE_PLAN } from '@/features/board/render/layout/layout';

/** The die's usable area (in the floorplan's own frame), the width of the edge columns and the height of the north and south bands. */
export const R: Rect = { x: DIE_PLAN.x + 24, y: DIE_PLAN.y + 24, w: DIE_PLAN.w - 48, h: DIE_PLAN.h - 48 };
const EDGE = { side: 104, north: 64, south: 84 };
export const CORE: Rect = {
  x: R.x + EDGE.side + cpufloor.GAP,
  y: R.y + EDGE.north + cpufloor.GAP,
  w: R.w - 2 * EDGE.side - 2 * cpufloor.GAP,
  h: R.h - EDGE.north - EDGE.south - 2 * cpufloor.GAP,
};

/** The west edge column: the slow links and the interrupt controller. */
function westColumn(): cpufloor.Node {
  return cpufloor.col(
    [
      cpufloor.leaf('usb', 'usb', { label: 'USB', sub: 'four lanes', shape: [1, 4], f: 1 }),
      cpufloor.leaf('display', 'display', { label: 'DISPLAY', sub: 'video pairs', shape: [1, 2], f: 1 }),
      cpufloor.leaf('intc', 'intc', { label: 'INTC', sub: 'four lines', shape: [4, 1], f: 1 }),
      cpufloor.leaf('timer', 'timer', { label: 'TIMER', sub: 'tick', f: 0.6 }),
      cpufloor.leaf('mpu', 'mpu', { label: 'MPU', sub: 'protection', f: 0.6 }),
    ],
    { px: EDGE.side },
  );
}

/** The north band: the power stubs and the SVID. */
function northBand(): cpufloor.Node {
  return cpufloor.row(
    [
      cpufloor.leaf('pwr', 'power', { label: 'POWER', sub: 'vcore · one stub per VRM phase', shape: [6, 1], f: 3 }),
      cpufloor.leaf('thermal', 'thermal', { label: 'SVID · THERMAL', sub: 'sensors · throttle', f: 1.2 }),
    ],
    { px: EDGE.north },
  );
}

/** The south band: the clock and the PCIe lanes. */
function southBand(): cpufloor.Node {
  return cpufloor.row(
    [
      cpufloor.leaf('clk', 'clock', { label: 'CLOCK · PLL', sub: '24 MHz', f: 1 }),
      cpufloor.leaf('pcie', 'pcie', {
        label: 'PCIe · NVMe · DMI',
        sub: '12 PCIe · 3 NVMe · 6 DMI lanes',
        shape: [21, 1],
        f: 4,
      }),
    ],
    { px: EDGE.south },
  );
}

/** The edge ring around `core`. */
export function ringTree(core: cpufloor.Node): cpufloor.Node {
  const mc = cpufloor.leaf('mc', 'mc', {
    label: 'MEMORY CONTROLLER',
    sub: 'six lanes a DIMM',
    shape: [1, 6],
    px: EDGE.side,
  });
  return cpufloor.col([northBand(), cpufloor.row([westColumn(), core, mc], { f: 1 }), southBand()], { zone: 'edge' });
}

/** The system bus under the core. */
export const fabric = (): cpufloor.Leaf =>
  cpufloor.leaf('fabric', 'fabric', { label: 'SYSTEM BUS', sub: 'RAM · devices', px: 50, zone: 'edge' });

export const links = (a: L[]): cpufloor.LinkSpec[] =>
  a.map(([id, kind, from, to, lanes, label, both]) => ({
    id,
    kind,
    from,
    to,
    ...(lanes === undefined ? {} : { lanes }),
    ...(label === undefined ? {} : { label }),
    ...(both === true ? { both } : {}),
  }));

/** The links every die has: the system bus to the edge blocks, the interrupt vector, the clock, the power into the core's top. */
export function edgeLinks(coreTops: string[], pcId: string, clockTo: string): L[] {
  const out: L[] = [
    ['fab-mc', 'mem', 'fabric', 'mc', 4, undefined, true],
    ['fab-pcie', 'mmio', 'fabric', 'pcie', 3, 'DMI · PCIe · NVMe', true],
    ['fab-usb', 'mmio', 'fabric', 'usb', 2],
    ['fab-display', 'mmio', 'fabric', 'display', 2],
    ['fab-intc', 'mmio', 'fabric', 'intc', 1],
    ['fab-timer', 'mmio', 'fabric', 'timer', 1],
    ['fab-mpu', 'mmio', 'fabric', 'mpu', 1],
    ['timer-intc', 'control', 'timer', 'intc', 1, 'tick'],
    ['irq-pc', 'irq', 'intc', pcId, 1, 'interrupt vector'],
    ['clk-core', 'control', 'clk', clockTo, 1, 'clock'],
    ['thermal-pwr', 'control', 'thermal', 'pwr', 1],
  ];
  for (const t of coreTops) {
    out.push([`pwr-${t}`, 'power', 'pwr', t, 1]);
  }
  return out;
}

/** The head of a stage column: its frame's id and label, and the engine's stage code. */
type StageHead = [id: string, label: string, stage: number];

/** One stage column: its frame on the die, around the blocks of the stage. */
export const frame = ([id, label, stage]: StageHead, kids: cpufloor.Node[], f: number): cpufloor.Node =>
  cpufloor.col(kids, { frame: { id, kind: 'stage', label, stage }, f });
