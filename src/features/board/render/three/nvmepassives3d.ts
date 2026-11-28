// The NVMe stick's passives (see the header of nvme3d.ts): the regulator's, the controller's, the DRAM's and the NAND's decoupling.
import type { Group } from 'three';
import { MM, passiveRow, passives } from './pcbkit3d';
import type * as pcbkit3dTypes from './pcbkit3d';
import { NVME_Z } from './nvmeframe3d';
import type * as nvmeframe3dTypes from './nvmeframe3d';

type Pkg = pcbkit3dTypes.Passive['pkg'];
/** A run of `n` parts from (x, y) mm, `step` mm apart: down the stick (`col`) or along it. */
interface Run {
  from: readonly [number, number];
  n: number;
  step: number;
  pkg: Pkg;
  col?: boolean;
  kind?: pcbkit3dTypes.Passive['kind'];
}

const one = (s: nvmeframe3dTypes.Stick, [x, y]: readonly [number, number], pkg: Pkg): pcbkit3dTypes.Passive => ({
  x: s.X0 + x * MM,
  y: s.Y0 + y * MM,
  pkg,
  kind: 'cap',
});

function run(s: nvmeframe3dTypes.Stick, r: Run): pcbkit3dTypes.Passive[] {
  const [x, y] = r.from,
    x0 = s.X0 + x * MM,
    y0 = s.Y0 + y * MM,
    kind = r.kind ?? 'cap';
  return r.col === true
    ? passiveRow(x0, y0, r.n, r.step * MM, r.pkg, kind, true, true)
    : passiveRow(x0, y0, r.n, r.step * MM, r.pkg, kind);
}

/** The regulator's, the controller's and the DRAM's. */
function westPassives(s: nvmeframe3dTypes.Stick): pcbkit3dTypes.Passive[] {
  return [
    ...[6.8, 7.9, 13.3, 14.4].map((y) => one(s, [4.55, y], '0603')),
    ...run(s, { from: [6.15, 6.4], n: 10, step: 0.95, pkg: '0201', col: true }),
    ...run(s, { from: [11.9, 3.5], n: 8, step: 1, pkg: '0402' }),
    ...run(s, { from: [7.6, 18.5], n: 13, step: 0.98, pkg: '0402' }),
    one(s, [8, 3.5], '0201'),
    { ...one(s, [11.2, 2.1], '0201'), turn: true },
    ...run(s, { from: [20.75, 5.2], n: 13, step: 0.95, pkg: '0201', col: true }),
    ...run(s, { from: [22, 3.6], n: 8, step: 0.95, pkg: '0201' }),
    ...run(s, { from: [22, 18.4], n: 8, step: 0.95, pkg: '0201' }),
  ];
}

/** The NAND's and the east end's. */
function eastPassives(s: nvmeframe3dTypes.Stick): pcbkit3dTypes.Passive[] {
  return [
    ...run(s, { from: [30.25, 5.6], n: 9, step: 1.35, pkg: '0402', col: true }),
    ...run(s, { from: [32, 3.9], n: 9, step: 2, pkg: '0402' }),
    ...run(s, { from: [32, 18.1], n: 9, step: 2, pkg: '0402' }),
    ...run(s, { from: [52.5, 3.9], n: 9, step: 2, pkg: '0402' }),
    ...run(s, { from: [52.5, 18.1], n: 9, step: 2, pkg: '0402' }),
    ...run(s, { from: [50.25, 6], n: 9, step: 1.25, pkg: '0402', col: true }),
    ...run(s, { from: [71, 6], n: 6, step: 2, pkg: '0603', col: true }),
    ...run(s, { from: [73.2, 3], n: 9, step: 2, pkg: '0402', col: true, kind: 'res' }),
    one(s, [76.7, 4], '0402'),
    one(s, [76.7, 18], '0402'),
  ];
}

/** The land-side caps on the controller's substrate, round its lid. */
function substrateCaps(s: nvmeframe3dTypes.Stick): pcbkit3dTypes.Passive[] {
  return [
    ...[9, 13.5, 18].flatMap((x) => [one(s, [x, 4.89], '0201'), one(s, [x, 17.11], '0201')]),
    ...[7, 11, 15].flatMap((y) => [
      { ...one(s, [7.39, y], '0201'), turn: true },
      { ...one(s, [19.61, y], '0201'), turn: true },
    ]),
  ];
}

/** All the stick's passives. Returns those on the board (the label drapes over them). */
export function nvmePassives(g: Group, s: nvmeframe3dTypes.Stick): pcbkit3dTypes.Passive[] {
  const parts = [...westPassives(s), ...eastPassives(s)];
  passives(g, parts, NVME_Z.top);
  const sub = NVME_Z.top + Math.min(1.4 * MM * 0.35, 18);
  passives(g, substrateCaps(s), sub);
  return parts;
}
