// A network card's ports, its crystal and the controller's west edge (niccopper.ts): the contacts' and lights' pins and the bus into the chip.
import { xJog } from './niccugeom';
import { qfnAt, qfnSide } from './niccupen';
import type { NicPlan } from './niccuplan';
import type { Line, Pen } from './niccutypes';

/** The jack's pins (mm from the board's west edge and the jack's slot-side edge): the contacts' two rows, their pitch, the lights' column. */
const PIN = {
  a: 10.4,
  b: 12.94,
  y0: 2.42,
  step: 1.015,
  ring: 0.7,
  drill: 0.35,
  led: 2.5,
  ledRing: 0.65,
  leg: 0.75,
  legDrill: 0.45,
  peg: 1.6,
} as const;
const CONTACTS = [
  'MDI0+',
  'MDI0-',
  'CT0',
  'MDI1+',
  'MDI1-',
  'CT1',
  'MDI2+',
  'MDI2-',
  'CT2',
  'MDI3+',
  'MDI3-',
  'CT3',
] as const;
/** The column the bus jogs at, and the crystal's lines' own. */
const XJ = 17;
const XJ_CRYSTAL = 19.5;
const CRYSTAL_NETS = ['XO', 'XI'] as const;

/** A port: its designator and its pin frame's slot-side edge. */
interface Port {
  J: string;
  jy: number;
}

/** The contacts, a centre tap to its capacitor, the pairs on into the bus. */
function contacts(pen: Pen, { J, jy }: Port, west: Line[]): void {
  for (const [i, c] of CONTACTS.entries()) {
    const x = i % 2 === 1 ? PIN.b : PIN.a,
      y = jy + PIN.y0 + PIN.step * i,
      net = `${J}${c}`;
    pen.sheet.holes.push({ id: `${J}.${i + 1}`, net, x, y, ring: PIN.ring, drill: PIN.drill, square: i === 0 });
    if (c.startsWith('CT')) {
      // the centre tap: on the back to its capacitor, the other end in the ground pour
      const [, e] = pen.part({ kind: 'cap', pkg: '0402', face: 'bottom', x: 8.4, y, turn: false, nets: ['GND', net] });
      pen.run(net, [[x, y], e], { layer: 'bottom' });
    } else {
      west.push({ net, x, y });
    }
  }
}

/** The lights: each anode on the 3.3 V plane, each cathode through its resistor east of the jack into the bus. */
function lights(pen: Pen, { J, jy }: Port, west: Line[]): void {
  for (const [col, ya, yk, k] of [
    ['G', 3.33, 1.3, 13],
    ['Y', 12.67, 14.7, 15],
  ] as const) {
    const ring = { ring: PIN.ledRing, drill: PIN.drill },
      cathode = `${J}L${col}K`;
    pen.sheet.holes.push(
      { id: `${J}.${k}`, net: '+3V3', x: PIN.led, y: jy + ya, ...ring },
      { id: `${J}.${k + 1}`, net: cathode, x: PIN.led, y: jy + yk, ...ring },
    );
    pen.run('+3V3', [
      [PIN.led, jy + ya],
      [4, jy + ya],
    ]);
    pen.via('+3V3', 4, jy + ya);
    const nets: [string, string] = [cathode, `${J}L${col}`],
      [a, b] = pen.part({ kind: 'res', pkg: '0402', face: 'top', x: 15.6, y: jy + yk, turn: false, nets });
    pen.run(cathode, [[PIN.led, jy + yk], a]);
    west.push({ net: `${J}L${col}`, x: b[0], y: jy + yk });
  }
}

/** The shield's legs and the plastic pegs. */
function shield(pen: Pen, { J, jy }: Port): void {
  for (const [x, y] of [
    [6.5, jy + 0.1],
    [13.4, jy + 0.1],
    [6.5, jy + 15.9],
    [13.4, jy + 15.9],
  ] as const) {
    pen.sheet.holes.push({ id: `${J}.S`, net: 'GND', x, y, ring: PIN.leg, drill: PIN.legDrill });
  }
  pen.sheet.npth.push({ x: 5.6, y: jy + 5, r: PIN.peg }, { x: 5.6, y: jy + 11, r: PIN.peg });
}

/** The jacks: their pins, legs and pegs; the pairs and the lights' lines into one bus west (returned north first). */
export function jacks(pen: Pen, plan: NicPlan): Line[] {
  const west: Line[] = [];
  for (const [j, jy] of plan.jys.entries()) {
    const port = { J: `J${j + 1}`, jy };
    contacts(pen, port, west);
    lights(pen, port, west);
    shield(pen, port);
  }
  return west.toSorted((a, b) => a.y - b.y);
}

/** The crystal south of the jacks, its two lines after the bus, a load capacitor on each to ground. */
export function crystalLines(pen: Pen, { cyX }: NicPlan): void {
  for (const [net, y] of [
    ['XO', cyX - 1.1],
    ['XI', cyX + 1.1],
  ] as const) {
    pen.pad(`Y1.${net}`, net, { face: 'top', x: 16.5, y, w: 1.9, h: 1 });
    const [, e] = pen.part({ kind: 'cap', pkg: '0402', face: 'top', x: 14, y, turn: false, nets: ['GND', net] });
    pen.run(net, [[16.5, y], e]);
  }
}

const crystalY = (plan: NicPlan, i: number): number => plan.cyX + (i === 0 ? -1.1 : 1.1);

function bgaWest(pen: Pen, plan: NicPlan, west: Line[]): void {
  const t0 = plan.chip.y + 2,
    xe = plan.chip.x + 1;
  const ball = (net: string, t: number): void => {
    pen.pad(`U1.${net}`, net, { face: 'top', x: xe, y: t, w: 0.4, h: 0.4 });
  };
  for (const [i, l] of west.entries()) {
    pen.run(l.net, xJog([l.x, l.y], { xj: XJ, t: t0 + i, x1: xe }));
    ball(l.net, t0 + i);
  }
  for (const [i, net] of CRYSTAL_NETS.entries()) {
    const t = t0 + west.length + 1 + i;
    pen.run(net, xJog([16.5, crystalY(plan, i)], { xj: XJ_CRYSTAL, t, x1: xe }));
    ball(net, t);
  }
}

function qfnWest(pen: Pen, plan: NicPlan, west: Line[]): void {
  const { chip } = plan,
    xe = chip.x + 0.05,
    nW = west.length;
  for (const [i, l] of west.entries()) {
    pen.run(l.net, xJog([l.x, l.y], { xj: XJ, t: qfnAt(chip.y, 2 + i), x1: xe }));
  }
  for (const [i, net] of CRYSTAL_NETS.entries()) {
    const t = qfnAt(chip.y, 2 + nW + i);
    pen.run(net, xJog([16.5, crystalY(plan, i)], { xj: XJ_CRYSTAL, t, x1: xe }));
  }
  const on = west.map((l, i): [number, string] => [2 + i, l.net]);
  qfnSide(pen, chip, { side: 'W', on: [...on, [2 + nW, 'XO'], [3 + nW, 'XI']] });
}

/** The controller's west edge: the bus jogs at one column, the crystal's lines at their own. */
export function westEdge(pen: Pen, plan: NicPlan, west: Line[]): void {
  if (plan.qfn) {
    qfnWest(pen, plan, west);
  } else {
    bgaWest(pen, plan, west);
  }
}
