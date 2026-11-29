// A network card's PCIe edge and the controller's north edge (niccopper.ts): the gold fingers, each wired pin's stub, and the lanes to the chip.
import { must } from '../../../../core/render/must';
import { edgeNet, edgePins, FINGER, pinAt, TAB } from './pcie';
import { southJog } from './niccugeom';
import { qfnAt, qfnSide } from './niccupen';
import type { NicPlan } from './niccuplan';
import { MM, PWR } from './niccuspec';
import type { Face, Line, Pen, Pt } from './niccutypes';

/** The edge pins the copper wires (the rest, the 12 V, JTAG and SMBus pins and the reserved ones, are left bare). */
const WIRED = /^(?<net>GND|\+3V3|PERST#|WAKE#|REFCLK[+-]|PE[RT]\d[+-]|PRSNT[12]#)$/u;
/** A finger's ends and where its stub starts. */
const FY0 = (FINGER.from - TAB) / MM;
const FY1 = FY0 + FINGER.len / MM;
const FS = FY1 - 0.3;

interface Finger {
  side: 'A' | 'B';
  net: string;
  x: number;
}
/** The lines still to run to the controller's north edge, by face. */
export interface NorthBus {
  top: Line[];
  bot: Line[];
}

const faceOf = (side: 'A' | 'B'): Face => (side === 'B' ? 'top' : 'bottom');

function fingerNet(side: 'A' | 'B', p: number, lanes: number): string {
  const n = edgeNet(side, p, lanes);
  if (!WIRED.test(n)) {
    return `NC ${side}${p}`;
  }
  return n.startsWith('PRSNT') ? 'PRSNT#' : n;
}

/** A gold finger per pin on each face. */
function goldFingers(pen: Pen, plan: NicPlan): Finger[] {
  const fingers: Finger[] = [];
  for (const side of ['A', 'B'] as const) {
    for (let p = 1; p <= edgePins(plan.lanes); p++) {
      const net = fingerNet(side, p, plan.lanes),
        x = plan.tx + pinAt(p) / MM;
      pen.sheet.pads.push({
        id: `${side}${p}`,
        net,
        face: faceOf(side),
        r: { x: x - 0.35, y: FY0, w: 0.7, h: FY1 - FY0 },
        c: [x, (FY0 + FY1) / 2],
        edge: true,
      });
      fingers.push({ side, net, x });
    }
  }
  return fingers;
}

/** PRSNT1# loops to the last PRSNT2# on the inner layer. */
function presence(pen: Pen, g: Finger, fingers: Finger[]): void {
  const start: Pt = [g.x, FS];
  if (g.side === 'A') {
    pen.run('PRSNT#', [start, [g.x, 2.3]], { layer: 'bottom' });
    pen.via('PRSNT#', g.x, 2.3);
    return;
  }
  const a = must(
    fingers.find((q) => q.side === 'A' && q.net === 'PRSNT#'),
    'PRSNT1# finger',
  );
  pen.run('PRSNT#', [start, [g.x, 1.8], [g.x + 0.5, 2.3]]);
  pen.via('PRSNT#', g.x + 0.5, 2.3);
  pen.run(
    'PRSNT#',
    [
      [a.x, 2.3],
      [g.x + 0.5, 2.3],
    ],
    { layer: 'in1' },
  );
}

/** The card's transmit pair: through its AC-coupling capacitor on the back by the fingers. */
function transmit(pen: Pen, g: Finger, bot: Line[]): void {
  const net = g.net.replace('PER', 'TX'),
    [a, b] = pen.part({ kind: 'cap', pkg: '0402', face: 'bottom', x: g.x, y: 3.4, turn: true, nets: [g.net, net] });
  pen.run(g.net, [[g.x, FS], a], { layer: 'bottom' });
  bot.push({ net, x: g.x, y: b[1] });
}

/** A supply's stub off its finger (ground to its pour, 3.3 V to a via on its plane). */
function supply(pen: Pen, g: Finger): void {
  const y = g.net === 'GND' ? 1 : 4;
  pen.run(
    g.net,
    [
      [g.x, FS],
      [g.x, y],
    ],
    { w: PWR, layer: faceOf(g.side) },
  );
  if (g.net === '+3V3') {
    pen.via('+3V3', g.x, y);
  }
}

function stub(pen: Pen, g: Finger, to: { fingers: Finger[]; bus: NorthBus }): void {
  if (g.net === 'GND' || g.net === '+3V3') {
    supply(pen, g);
  } else if (g.net === 'PRSNT#') {
    presence(pen, g, to.fingers);
  } else if (/^PER\d/u.test(g.net)) {
    transmit(pen, g, to.bus.bot);
  } else if (!g.net.startsWith('NC')) {
    (g.side === 'B' ? to.bus.top : to.bus.bot).push({ net: g.net, x: g.x, y: FS });
  }
}

/** The PCIe edge: a gold finger per pin on each face, each wired pin's stub into the board. */
export function edgeFingers(pen: Pen, plan: NicPlan): NorthBus {
  const fingers = goldFingers(pen, plan),
    bus: NorthBus = { top: [], bot: [] };
  for (const g of fingers) {
    stub(pen, g, { fingers, bus });
  }
  return bus;
}

/** How far the lines shift to stand inside `lo` to `hi`. */
function shiftInto([mn, mx]: [number, number], [lo, hi]: [number, number]): number {
  if (mn < lo) {
    return lo - mn;
  }
  return mx > hi ? hi - mx : 0;
}

/** Where a line at `x` goes: the lines close to the balls' span. */
function closer(plan: NicPlan, bus: NorthBus): (x: number) => number {
  const lo = plan.chip.x + 2,
    hi = plan.chip.x + plan.chip.w - 1,
    xs = [...bus.top, ...bus.bot].map((l) => l.x),
    mn = Math.min(...xs),
    mx = Math.max(...xs);
  const s = Math.min(1, (hi - lo) / (mx - mn)),
    d = shiftInto([mn, mx], [lo, hi]);
  return (x) => (s < 1 ? lo + (x - mn) * s : x + d);
}

/**
 * A BGA: the lines close to the balls' span (a 45-degree jog each, the same for both faces); the component side's end on the first row's balls,
 * the back's in vias on the second row (staggered to a third where they close tighter than a via's pitch).
 */
function bgaNorth(pen: Pen, plan: NicPlan, bus: NorthBus): void {
  const { chip } = plan,
    map = closer(plan, bus);
  for (const l of bus.top) {
    const t = map(l.x);
    pen.run(l.net, southJog([l.x, l.y], { yj: 5, t, y1: chip.y + 1 }));
    pen.pad(`U1.${l.net}`, l.net, { face: 'top', x: t, y: chip.y + 1, w: 0.4, h: 0.4 });
  }
  const bs = bus.bot.toSorted((a, b) => a.x - b.x),
    gaps = bs.slice(1).map((l, i) => map(l.x) - map(must(bs[i], 'line').x)),
    pitch = Math.min(...gaps);
  for (const [i, l] of bs.entries()) {
    const t = map(l.x),
      yv = chip.y + 2 + (pitch < 0.85 && i % 2 === 1 ? 1 : 0);
    pen.run(l.net, southJog([l.x, l.y], { yj: 5, t, y1: yv }), { layer: 'bottom' });
    pen.via(l.net, t, yv);
  }
}

/** A QFN: the back's lines drop through vias half a pitch west, short of it; on the component side the whole bus closes to its pads' pitch. */
function qfnNorth(pen: Pen, plan: NicPlan, bus: NorthBus): void {
  const { chip } = plan,
    all: Line[] = [...bus.top];
  for (const l of bus.bot) {
    pen.run(
      l.net,
      [
        [l.x, l.y],
        [l.x, 5],
        [l.x - 0.5, 5.5],
        [l.x - 0.5, 6],
      ],
      { layer: 'bottom' },
    );
    pen.via(l.net, l.x - 0.5, 6);
    all.push({ net: l.net, x: l.x - 0.5, y: 6 });
  }
  const sorted = all.toSorted((a, b) => a.x - b.x),
    k0 = 8 - sorted.length / 2;
  for (const [i, l] of sorted.entries()) {
    pen.run(l.net, southJog([l.x, l.y], { yj: 7, t: qfnAt(chip.x, k0 + i), y1: chip.y + 0.05 }));
  }
  qfnSide(pen, chip, { side: 'N', on: sorted.map((l, i) => [k0 + i, l.net]) });
}

/** The controller's north edge: the receive pairs and WAKE# on the component side, the rest from vias. */
export function northEdge(pen: Pen, plan: NicPlan, bus: NorthBus): void {
  if (plan.qfn) {
    qfnNorth(pen, plan, bus);
  } else {
    bgaNorth(pen, plan, bus);
  }
}
