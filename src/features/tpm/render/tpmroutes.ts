// The runs and vias of the TPM module's copper (`tpmcopper.ts`): the LPC bus, the rails, the strap pins and the ground vias.
import type { Rect } from '../../board/render/layout/layout';
import { CU } from './tpmnets';
import * as trace from './tpmtrace';

export type Layer = 'top' | 'bottom';
/** A copper run: its net, layer, width and polyline. */
export interface Trace {
  net: string;
  layer: Layer;
  w: number;
  pts: trace.Pt[];
}
/** A via, through both layers. */
export interface Via {
  net: string;
  x: number;
  y: number;
}

/** What the router works on: where the chip's legs, the header's contacts and the passives' pads lie, and the copper laid so far. */
export interface Board {
  pcb: Rect;
  leg: (p: number) => trace.Pt;
  pin: (p: number) => trace.Pt;
  pc: (id: string) => trace.Pt;
  traces: Trace[];
  vias: Via[];
}

interface Run {
  net: string;
  w?: number;
  layer?: Layer;
}

const run = (b: Board, { net, w = CU.sig, layer = 'top' }: Run, pts: trace.Pt[]): void => {
  b.traces.push({ net, layer, w, pts: trace.chamfer(trace.clean(pts)) });
};
export const via = (b: Board, net: string, [x, y]: trace.Pt): void => {
  b.vias.push({ net, x, y });
};
/** A pad straight along y to its via: a ground pin or a part's ground end down to the plane. */
const toVia = (b: Board, net: string, [p, y]: [trace.Pt, number]): void => {
  run(b, { net }, [p, [p[0], y]]);
  via(b, net, [p[0], y]);
};

/** The LPC bus: each line drops to its contact on the near row, or down a lane between that row's pads to the far row; CLKRUN# to ground. `jog` is where a lane leaves its leg. */
export function routeBus(b: Board, jog: number): void {
  const { leg, pin } = b,
    yC = (pin(1)[1] + pin(2)[1]) / 2,
    gap = (a: number, c: number) => (pin(a)[0] + pin(c)[0]) / 2,
    sig = (net: string, pts: trace.Pt[]) => {
      run(b, { net }, pts);
    };
  const [x16] = leg(16);
  sig('GND', trace.drop(leg(15), pin(3)));
  sig('LRESET#', [leg(16), [x16, yC - 4], [x16 - 4, yC], [pin(2)[0] + (pin(2)[1] - yC), yC], pin(2)]);
  sig('LAD3', trace.drop(leg(17), pin(5)));
  sig('LAD2', trace.lane(leg(20), { y0: jog, x: gap(5, 7) }, pin(6)));
  sig('LCLK', trace.drop(leg(21), pin(7)));
  sig('LFRAME#', trace.lane(leg(22), { y0: jog, x: gap(7, 9) - 4 }, pin(8)));
  sig('LAD1', trace.lane(leg(23), { y0: jog, x: gap(7, 9) + 4 }, pin(10)));
  sig('LAD0', trace.drop(leg(26), pin(9)));
  sig('SERIRQ', trace.lane(leg(27), { y0: jog + 2.5, x: gap(9, 11) }, pin(12)));
  sig('LPCPD#', trace.drop(leg(28), pin(11)));
}

/** The main rail: the strap under the body from pin 10 to pin 19, pin 24 across to it, and the trunk (at `yTrunk`) west past the caps to contact 1. */
export function routeRail(b: Board, yTrunk: number): void {
  const { pcb, leg, pin, pc } = b,
    net = '+3V',
    strap = { net, w: CU.strap },
    [x10] = leg(10),
    [x24] = leg(24);
  run(b, strap, [leg(10), leg(19)]);
  run(b, strap, [leg(24), [x24, pcb.y + 125], [x10, pcb.y + 125]]);
  run(b, { net, w: CU.rail }, [[x10, yTrunk], [pin(1)[0], yTrunk], pin(1)]);
  run(b, { net }, [pc('C2.2'), [pc('C2.2')[0], yTrunk]]);
  run(b, { net }, [pc('C3.1'), [pc('C3.1')[0], yTrunk]]);
}

/** The strap pins: PP through its pull-down, GPIO through its resistor to the LED; the test inputs, the ground pins and every part's ground end down a via to the plane. */
export function routeStraps(b: Board, { yPP, yGPIO }: { yPP: number; yGPIO: number }): void {
  const { pcb, leg, pc } = b,
    [dx, dy] = pc('D1.1');
  run(b, { net: 'PP' }, [leg(7), [leg(7)[0], yPP], pc('R1.1')]);
  run(b, { net: 'GPIO' }, [leg(6), [leg(6)[0], yGPIO], pc('R2.1')]);
  run(b, { net: 'LED' }, [pc('R2.2'), [dx - (dy - yGPIO), yGPIO], pc('D1.1')]);
  const grounds: [trace.Pt, number][] = [
    [leg(11), 62],
    [leg(9), 56],
    [leg(8), 70],
    [leg(4), 56],
    [leg(18), 135],
    [leg(25), 135],
    [pc('C1.1'), 172],
    [pc('C2.1'), 44],
    [pc('C3.2'), 146],
    [pc('C4.2'), 280],
    [pc('R1.2'), 112],
    [pc('D1.2'), 128],
  ];
  for (const [p, y] of grounds) {
    toVia(b, 'GND', [p, pcb.y + y]);
  }
}

/** The standby rail: pin 5 down a via, along the underside round the contacts to contact 14, and on the top to its cap. */
export function routeStandby(b: Board): void {
  const { pcb, leg, pin, pc } = b,
    net = '+3VSB',
    [p14x] = pin(14),
    v5: trace.Pt = [leg(5)[0], pcb.y + 56],
    y1 = pcb.y + 100,
    x2 = pcb.x + 300,
    y2 = y1 + (x2 - v5[0]);
  toVia(b, net, [leg(5), v5[1]]);
  run(b, { net, w: CU.strap, layer: 'bottom' }, [v5, [v5[0], y1], [x2, y2], [p14x - 24, y2], [p14x, y2 + 24], pin(14)]);
  run(b, { net }, [pin(14), pc('C4.1')]);
}
