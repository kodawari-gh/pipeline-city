// The boxes in the air's way (`plan.ts`): the case's air, the parts' boxes by the kind of each body, and the supply's bay with its casing.
import type { Snapshot } from '@/worker/protocol';
import * as specs from '../../../sim/specs';
import { CASE_IN } from '../../layout/layout';
import { BOARD_Z, CASE_FRONT, CASE_Z } from '@/features/room/render/three/roomplan';
import { basementPlan, psuFan, psuOpening } from '../basement3d';
import { COOLER_AIR } from '../cooler3d';
import * as grid from './grid';
import type { AirBody } from './planTypes';

interface Bounds {
  min: grid.V3;
  max: grid.V3;
}
type Axis = 0 | 1 | 2;
type Span = [number, number];

/** The tray's face: the air's floor. The case's air is its inside, from the tray to the glass. */
const TRAY_Z = CASE_Z + 70;

/** How well air passes each kind of body, along x, y and z. */
const BODY_K: Partial<Record<string, grid.V3>> = {
  board: [0, 0, 0],
  basement: [0, 0, 0],
  // the drives stand in the front fans' air with gaps between them
  cage: [0.45, 0.2, 0.15],
  // the sticks stand on edge: air runs along them, hardly across
  ram: [0.3, 0.8, 0.15],
  nic: [0.1, 0.1, 0.1],
  'vrm-sink': [0.6, 0.5, 0.05],
  'ram-sink': [0.6, 0.5, 0.05],
  // a card's fans blow up into its fins: the air leaves along its length and over its top edge
  gpu: [0.45, 0.3, 0.45],
  npu: [0.45, 0.3, 0.45],
};
/** The kinds whose box is a heat exchanger the air passes through, when a device is fitted there. */
const EXCHANGERS = new Set(['gpu', 'npu', 'vrm-sink', 'ram-sink']);

const box = (id: string, b: Bounds, o: { k: grid.V3; part?: string | undefined }): grid.AirBox => ({
  id,
  min: b.min,
  max: b.max,
  k: o.k,
  ...(o.part === undefined ? {} : { part: o.part }),
});
const map3 = (f: (a: Axis) => number): grid.V3 => [f(0), f(1), f(2)];

/** The look a spec names (a cooler's, a card's), or '' with none. */
export function visualOf(spec: string): string {
  const found = specs.getSpec(spec);
  return found && 'visual' in found && typeof found.visual === 'string' ? found.visual : '';
}

/** The case's air as a box: its inside, tray to glass (world: y is up, so the layout's y runs the other way). */
export function airDomain(): Bounds {
  return { min: [CASE_IN.x, -(CASE_IN.y + CASE_IN.h), TRAY_Z], max: [CASE_IN.x + CASE_IN.w, -CASE_IN.y, CASE_FRONT] };
}

/** The air passes the supply's casing this well along x, y and z: it goes through the unit, round its parts. */
const PSU_K: grid.V3 = [0.5, 0.4, 0.5];

/**
 * The power supply's bay in the machine's space (the basement's plan, world y up), with its fan and its rear opening, or null with no supply fitted. The fan is on
 * its underside, over the floor's opening: it draws the room's air up through the unit, and the air leaves by the opening in the rear wall.
 */
export interface PsuBay {
  id: string;
  min: grid.V3;
  max: grid.V3;
  fan: { x: number; z: number; r: number } | null;
  opening: { y: number; z: number; hw: number; hh: number };
}
export function psuBay(s: Snapshot): PsuBay | null {
  const d = s.devices.find((x) => x.kind === 'psu');
  if (!d) {
    return null;
  }
  const u = basementPlan().psu,
    f = psuFan(u),
    o = psuOpening(u),
    spec = specs.getSpec(d.spec),
    fan = spec !== undefined && 'fan' in spec && spec.fan;
  return {
    id: d.id,
    min: [u.x, -(u.y + u.h), u.z0],
    max: [u.x + u.w, -u.y, u.z1],
    fan: fan ? { x: f.x, z: f.z, r: f.r } : null,
    opening: { y: -(o.y0 + o.y1) / 2, z: (o.z0 + o.z1) / 2, hw: (o.y1 - o.y0) / 2, hh: (o.z1 - o.z0) / 2 },
  };
}

/** The first and the last cell of the case's grid along one axis whose centres are inside the unit, and where a run of cells starts and ends. */
function unitCells(bay: PsuBay): { first: grid.V3; last: grid.V3; span: (a: Axis, lo: number, hi: number) => Span } {
  const dom = airDomain(),
    { n, h } = grid.gridShape(dom.min, dom.max);
  const inCells = (v: number, a: Axis): number => (v - dom.min[a]) / h[a] - 0.5;
  const at = (a: Axis, i: number): number => dom.min[a] + i * h[a];
  return {
    first: map3((a) => Math.max(0, Math.ceil(inCells(bay.min[a], a)))),
    last: map3((a) => {
      const i = Math.floor(inCells(bay.max[a], a));
      return Math.min(n[a] - 1, i);
    }),
    span: (a, lo, hi) => [at(a, lo), at(a, hi + 1)],
  };
}

/** The box over one span of each axis. */
const cells = (xs: Span, ys: Span, zs: Span): Bounds => ({
  min: [xs[0], ys[0], zs[0]],
  max: [xs[1], ys[1], zs[1]],
});

/**
 * The supply's casing: walls over its unit and on its east, south and north sides that the air does not pass. Its fan is under it and its rear is the grille,
 * so the air goes in at the foot, through the unit and out at the rear, and not up into the case as a box with open faces would let it.
 * Each wall is a layer of whole cells of the grid, the outermost ones of the unit: a wall of no air shuts the cell it touches along its normal, however thin
 * it is, so a thin wall inside a cell would shut the cell's whole width (and leave a dead pocket in the unit).
 */
function casing(bay: PsuBay): grid.AirBox[] {
  const { first, last, span } = unitCells(bay),
    { id } = bay;
  const [i0, j0, k0] = first,
    [i1, j1, k1] = last;
  if (i1 < i0 || j1 < j0 || k1 < k0) {
    return [];
  }
  const X = span(0, i0, i1),
    Y = span(1, j0, j1),
    Z = span(2, k0, k1);
  const wall = (name: string, c: Bounds, k: grid.V3): grid.AirBox => box(`${id}.${name}`, c, { k });
  return [
    wall('lid', cells(X, span(1, j1, j1), Z), [1, 0, 1]),
    wall('east', cells(span(0, i1, i1), Y, Z), [0, 1, 1]),
    wall('south', cells(X, Y, span(2, k0, k0)), [1, 1, 0]),
    wall('north', cells(X, Y, span(2, k1, k1)), [1, 1, 0]),
  ];
}

/** A slab of wall thinner than this is left out of a cut box: a cell of the grid it touched would be walled off whole by it (a wall of no air shuts its cell, however thin). */
const SLIVER = 100;

/** A box with a box taken out of it: the slabs that are left (the box as it is when they do not meet). */
function carve(out: Bounds & { id: string }, hole: Bounds, k: grid.V3): grid.AirBox[] {
  const { id } = out,
    lo = map3((a) => Math.max(out.min[a], hole.min[a])),
    hi = map3((a) => Math.min(out.max[a], hole.max[a]));
  if (([0, 1, 2] as const).some((a) => lo[a] >= hi[a])) {
    return [box(id, out, { k })];
  }
  const pieces: grid.AirBox[] = [],
    min = map3((a) => out.min[a]),
    max = map3((a) => out.max[a]);
  for (const a of [0, 1, 2] as const) {
    if (lo[a] - min[a] >= SLIVER) {
      const m = map3((i) => (i === a ? lo[a] : max[i]));
      pieces.push(box(`${id}.${a}-`, { min: map3((i) => min[i]), max: m }, { k }));
    }
    if (max[a] - hi[a] >= SLIVER) {
      const n = map3((i) => (i === a ? hi[a] : min[i]));
      pieces.push(box(`${id}.${a}+`, { min: n, max: map3((i) => max[i]) }, { k }));
    }
    min[a] = lo[a];
    max[a] = hi[a];
  }
  return pieces;
}

/** The cooler's own box, by its look: the tower's stack, the stock heatsink, or else the pump head. */
function coolerBox(id: string, visual: string): grid.AirBox {
  if (visual === 'cooler-tower') {
    const t = COOLER_AIR.tower;
    const stack: Bounds = { min: [t.x, -(t.y + t.h), t.z0], max: [t.x + t.w, -t.y, t.z1] };
    return box(id, stack, { k: [0.7, 0.7, 0.03], part: id });
  }
  if (visual === 'cooler-stock') {
    const w = COOLER_AIR.stock.w / 2;
    const sink: Bounds = { min: [-w, -w, BOARD_Z], max: [w, w, COOLER_AIR.stock.z1] };
    return box(id, sink, { k: [0.4, 0.4, 0.05], part: id });
  }
  const { r, top } = COOLER_AIR.pump;
  return box(id, { min: [-r, -r, BOARD_Z], max: [r, r, top] }, { k: [0, 0, 0] });
}

/** The boxes of one body. */
function bodyBoxes(s: Snapshot, b: AirBody, bay: PsuBay | null): grid.AirBox[] {
  const d = s.devices.find((x) => x.id === b.id);
  if (b.kind === 'basement' && bay) {
    // the supply stands in the basement: its unit is a part the air goes through, the rest of the basement stays a wall
    return [...carve(b, bay, [0, 0, 0]), box(bay.id, bay, { k: PSU_K, part: bay.id }), ...casing(bay)];
  }
  if (b.kind === 'cooler') {
    return [coolerBox(b.id, d ? visualOf(d.spec) : '')];
  }
  if (b.kind === 'radiator') {
    const front = s.devices.find((x) => x.kind === 'radiator')?.slot === 'rad-front';
    return [box(b.id, b, { k: front ? [0.3, 0.02, 0.02] : [0.02, 0.3, 0.02], part: b.id })];
  }
  const k = BODY_K[b.kind];
  if (!k) {
    return [];
  }
  return [box(b.id, b, { k, part: d && EXCHANGERS.has(b.kind) ? b.id : undefined })];
}

/** The boxes in the air's way, by the kind of each body. The tower's stack, the stock heatsink and the pump head are the coolers' own boxes. */
export function boxesOf(s: Snapshot, bodies: readonly AirBody[]): grid.AirBox[] {
  const bay = psuBay(s);
  return bodies.flatMap((b) => bodyBoxes(s, b, bay));
}
