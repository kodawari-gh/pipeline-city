// A network card's power (niccopper.ts): the regulator (a dual buck in a 3x3 DFN) with its inductors and polymer capacitors, and the
// controller's supply (a QFN's south pads, a BGA's field of plane vias).
import { must } from '../../../../core/render/must';
import type * as layoutTypes from '../layout/layout';
import { qfnAt, qfnSide } from './niccupen';
import type { NicPlan } from './niccuplan';
import { PWR, WIDE } from './niccuspec';
import type { Can, Pen } from './niccutypes';

/** What the regulator's side puts on the board that the pour and the parts need. */
export interface Regulator {
  inductors: layoutTypes.Rect[];
  cans: Can[];
}

/** The DFN's pads: 3.3 V in on the west, the two switching nodes on the east. */
function dfnPads(pen: Pen, { xR, yR }: NicPlan, ry: (k: number) => number): void {
  const west = ['+3V3', '+3V3', '+3V3', 'VCORE', 'V1P8'],
    east = ['SW1', 'SW1', 'NC U3.PG', 'SW2', 'SW2'],
    side = { face: 'top', w: 0.7, h: 0.25 } as const;
  for (const [k, net] of west.entries()) {
    pen.pad(`U3.${k + 1}`, net, { ...side, x: xR - 1.3, y: ry(k) });
  }
  for (const [k, net] of east.entries()) {
    pen.pad(`U3.${10 - k}`, net, { ...side, x: xR + 1.3, y: ry(k) });
  }
  pen.pad('U3.EP', 'GND', { face: 'top', x: xR, y: yR, w: 1.4, h: 2.4 });
}

/** The 3.3 V input to its via and capacitor, the two rails' vias by the west pads. */
function dfnSupply(pen: Pen, { xR, yR }: NicPlan, ry: (k: number) => number): void {
  const rw = xR - 1.3;
  pen.run('+3V3', [
    [rw, ry(0)],
    [rw, ry(2)],
  ]);
  pen.run('+3V3', [
    [rw, ry(0)],
    [xR - 2.6, ry(0)],
  ]);
  pen.via('+3V3', xR - 2.6, ry(0));
  const at = { x: xR - 2.6, y: yR - 3 },
    [, ci] = pen.part({ kind: 'cap', pkg: '0603', face: 'top', ...at, turn: true, nets: ['GND', '+3V3'] });
  pen.run('+3V3', [[xR - 2.6, ry(0)], ci]);
  pen.run('VCORE', [
    [rw, ry(3)],
    [xR - 2.6, ry(3)],
  ]);
  pen.via('VCORE', xR - 2.6, ry(3));
  pen.run('V1P8', [
    [rw, ry(4)],
    [rw, yR + 2.3],
  ]);
  pen.via('V1P8', rw, yR + 2.3);
}

/** A switching node to its inductor, then out along a wide run to its can, two vias down to its plane on the way. */
function buck(pen: Pen, plan: NicPlan, rail: { sw: string; out: string; s: -1 | 1 }): layoutTypes.Rect {
  const { xR, yR, pcx } = plan,
    { sw, out, s } = rail,
    re = xR + 1.3,
    ly = yR + 5 * s,
    k = s < 0 ? 0 : 4,
    y = yR - 1 + 0.5 * k,
    ref = `L${k === 0 ? 1 : 2}`,
    land = { face: 'top', y: ly, w: 1.3, h: 3.4 } as const;
  pen.run(sw, [
    [re, y],
    [re, y - s * 0.5],
  ]);
  pen.run(
    sw,
    [
      [re, y],
      [xR + 2.2, y],
      [xR + 3.45, y + s * 1.25],
      [xR + 3.45, ly],
    ],
    { w: WIDE },
  );
  pen.pad(`${ref}.1`, sw, { ...land, x: xR + 3.45 });
  pen.pad(`${ref}.2`, out, { ...land, x: xR + 6.55 });
  pen.run(
    out,
    [
      [xR + 6.55, ly],
      [pcx - 2.2, ly],
    ],
    { w: WIDE },
  );
  pen.via(out, xR + 7.9, ly - 0.35);
  pen.via(out, xR + 7.9, ly + 0.35);
  return { x: xR + 3, y: ly - 2, w: 4, h: 4 };
}

/** The cans: two on the core rail, one on 1.8 V, one on the 3.3 V input; each + pad west, its - pad east in the ground pour. */
function polymerCans(pen: Pen, { yR, pcx }: NicPlan): Can[] {
  const cans: Can[] = [],
    land = { face: 'top', w: 2, h: 1.6 } as const;
  for (const [y, net] of [
    [yR - 11, 'VCORE'],
    [yR - 5, 'VCORE'],
    [yR + 5, 'V1P8'],
    [yR + 11, '+3V3'],
  ] as const) {
    const ref = pen.nextRef('cap');
    pen.pad(`${ref}.1`, net, { ...land, x: pcx - 2.2, y });
    pen.pad(`${ref}.2`, 'GND', { ...land, x: pcx + 2.2, y });
    cans.push({ ref, x: pcx, y, r: 2.5 });
  }
  pen.run(
    'VCORE',
    [
      [pcx - 2.2, yR - 11],
      [pcx - 2.2, yR - 5],
    ],
    { w: WIDE },
  );
  pen.run(
    '+3V3',
    [
      [pcx - 2.2, yR + 11],
      [pcx - 4.2, yR + 11],
    ],
    { w: PWR },
  );
  pen.via('+3V3', pcx - 4.2, yR + 11);
  return cans;
}

/** The regulator: 3.3 V in, its two switching nodes to the inductors, the core and 1.8 V rails out to the cans. */
export function regulator(pen: Pen, plan: NicPlan): Regulator {
  const ry = (k: number): number => plan.yR - 1 + 0.5 * k;
  dfnPads(pen, plan, ry);
  dfnSupply(pen, plan, ry);
  const inductors = [
    buck(pen, plan, { sw: 'SW1', out: 'VCORE', s: -1 }),
    buck(pen, plan, { sw: 'SW2', out: 'V1P8', s: 1 }),
  ];
  return { inductors, cans: polymerCans(pen, plan) };
}

/** A QFN's south pads down to vias, a capacitor on each on the back, its ground pad stitched by vias. */
function qfnPower(pen: Pen, { chip }: NicPlan): void {
  const rails = ['+3V3', 'VCORE', 'V1P8', 'VCORE', '+3V3', 'VCORE', 'V1P8'];
  qfnSide(pen, chip, { side: 'S', on: rails.map((net, i) => [1 + 2 * i, net]) });
  for (const [i, net] of rails.entries()) {
    const x = qfnAt(chip.x, 1 + 2 * i),
      yv = chip.y + chip.h + 0.8;
    pen.run(net, [
      [x, chip.y + chip.h - 0.05],
      [x, yv],
    ]);
    pen.via(net, x, yv);
    const [a] = pen.part({
      kind: 'cap',
      pkg: '0402',
      face: 'bottom',
      x,
      y: yv + 1.05,
      turn: true,
      nets: [net, 'GND'],
    });
    pen.run(net, [[x, yv], a], { layer: 'bottom' });
  }
  pen.pad('U1.EP', 'GND', { face: 'top', x: chip.x + chip.w / 2, y: chip.y + chip.h / 2, w: 5, h: 5 });
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      pen.via('GND', chip.x + 3 + 1.5 * i, chip.y + 3 + 1.5 * j);
    }
  }
}

/** The net of the BGA's via at column `i`, row `j`. */
function ballNet(i: number, j: number): string {
  if ((i + j) % 2 === 0) {
    return 'GND';
  }
  if (Math.max(Math.abs(i - 4), Math.abs(j - 4)) <= 2) {
    return 'VCORE';
  }
  return j < 4 ? '+3V3' : 'V1P8';
}

/** The field of plane vias under a BGA, with capacitors between them on the back. */
function bgaField(pen: Pen, { chip }: NicPlan): void {
  const vx = (i: number): number => chip.x + 4.5 + 2 * i,
    vy = (j: number): number => chip.y + 4.5 + 2 * j;
  for (let i = 0; i < 9; i++) {
    for (let j = 0; j < 9; j++) {
      pen.via(ballNet(i, j), vx(i), vy(j));
    }
  }
  for (let j = 1; j < 9; j += 2) {
    for (let i = 0; i < 8; i += 2) {
      const n = ballNet(i, j),
        at = { x: vx(i) + 1, y: vy(j) },
        [a, b] = pen.part({ kind: 'cap', pkg: '0402', face: 'bottom', ...at, turn: false, nets: [n, 'GND'] });
      pen.run(n, [[vx(i), vy(j)], a], { layer: 'bottom' });
      pen.run('GND', [b, [vx(i + 1), vy(j)]], { layer: 'bottom' });
    }
  }
}

/** The row of capacitors by the sink's south edge, and the sink's push pins through two opposite corners. */
function sinkRow(pen: Pen, S: layoutTypes.Rect): void {
  const ys = S.y + S.h + 1.6,
    rails = ['VCORE', 'V1P8', '+3V3'];
  for (let k = 0; k < 12; k++) {
    const x = S.x + 4 + (k * (S.w - 8)) / 11,
      n = must(rails[k % 3], 'rail'),
      [a] = pen.part({ kind: 'cap', pkg: '0402', face: 'top', x, y: ys, turn: true, nets: [n, 'GND'] });
    pen.run(n, [[x, ys - 1.15], a]);
    pen.via(n, x, ys - 1.15);
  }
  pen.sheet.npth.push({ x: S.x + 3, y: S.y + 3, r: 1.4 }, { x: S.x + S.w - 3, y: S.y + S.h - 3, r: 1.4 });
}

/** The controller's power: under and by a QFN, or a BGA and its sink. */
export function chipPower(pen: Pen, plan: NicPlan): void {
  if (plan.qfn) {
    qfnPower(pen, plan);
    return;
  }
  bgaField(pen, plan);
  sinkRow(pen, must(plan.sink, 'sink'));
}
