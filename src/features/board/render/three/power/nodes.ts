// The places of the power lens's shape (`net.ts`): flat plates of light where the wall socket, the regulators and the fan hub are.
import type { Rect } from '@/core/render/camera';
import { FAN_HUB, GEO } from '../../layout/layout';
import type * as ledger from './ledger';
import type { PowerNode, ShapeIn } from './net';
import type { CableRun } from './runs';

/** The cords from the wall: the mains, a source's own power. */
export const MAINS: ReadonlySet<string> = new Set(['pcmains', 'monmains']);

/** How far over the board's face the plates lie (units): above the solder mask's drawing, under the parts that stand on the board. */
const NODE_LIFT = 24;
/** The half-extents of the wall socket's plate round its plugs (units), and how far it lies over their seat (behind it, in the room: the plugs' plate is the wall's). */
const OUTLET: NonNullable<ShapeIn['outlet']> = { padX: 760, padY: 470, lift: -10 };

/** A hub: a flat plate over a rect of the board (layout units, y down). */
function plate({
  id,
  r,
  z,
  watts,
  state,
}: Pick<PowerNode, 'id' | 'watts' | 'state'> & { r: Rect; z: number }): PowerNode {
  return {
    id,
    role: 'hub',
    at: [r.x + r.w / 2, -(r.y + r.h / 2), z],
    ex: [r.w / 2, 0, 0],
    ey: [0, r.h / 2, 0],
    round: Math.min(r.w, r.h) * 0.2,
    watts,
    state,
  };
}

const live = (w: number): ledger.FlowState => (w > 0.05 ? 'on' : 'idle');

/** The plate's middle and half-extents: the real one's own outline, or round the plugs' middles by a pad. */
function outletBox(
  o: NonNullable<ShapeIn['outlet']>,
  outlets: readonly CableRun[],
): { x: number; y: number; hx: number; hy: number } {
  if ('box' in o) {
    return o.box;
  }
  const xs = outlets.map((r) => r.seat.at[0]),
    ys = outlets.map((r) => r.seat.at[1]);
  const x0 = Math.min(...xs),
    x1 = Math.max(...xs),
    y0 = Math.min(...ys),
    y1 = Math.max(...ys);
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, hx: (x1 - x0) / 2 + o.padX, hy: (y1 - y0) / 2 + o.padY };
}

/** The wall socket the mains cords go into: a plate round both plugs. */
function wallNodes(i: ShapeIn, runs: readonly CableRun[]): PowerNode[] {
  const outlets = runs.filter((r) => MAINS.has(r.id));
  const [lead] = outlets;
  if (!lead) {
    return [];
  }
  const o = i.outlet ?? OUTLET,
    b = outletBox(o, outlets);
  return [
    {
      id: 'node.wall',
      role: 'source',
      at: [b.x, b.y, lead.seat.at[2] + o.lift],
      ex: [b.hx, 0, 0],
      ey: [0, b.hy, 0],
      round: 'box' in o ? 130 : 240,
      watts: (l) => l.pcW + l.monW,
      state: (l) => (outlets.some((r) => l.missing(r.id)) ? 'missing' : live(l.pcW + l.monW)),
    },
  ];
}

/** The hubs that take power in and hand it on: the regulators on the board and the fan hub on the tray. */
function hubNodes(i: ShapeIn, runs: readonly CableRun[]): PowerNode[] {
  const kinds = new Set(i.s.devices.map((d) => d.kind));
  if (!kinds.has('psu')) {
    return [];
  }
  const out: PowerNode[] = [],
    z = i.boardZ + NODE_LIFT;
  // (a regulator takes in what it hands on and what it wastes)
  if (kinds.has('cpu')) {
    out.push(
      plate({
        id: 'node.vrm',
        r: GEO.vrm,
        z,
        watts: (l) => l.vrm.cpu.out + l.vrm.cpu.loss,
        state: (l) => (l.missing('cpu') ? 'missing' : live(l.vrm.cpu.out)),
      }),
    );
  }
  if (kinds.has('ram')) {
    out.push(
      plate({
        id: 'node.dvrm',
        r: GEO.dvrm,
        z,
        watts: (l) => l.vrm.ram.out + l.vrm.ram.loss,
        state: (l) => (l.missing('atx') ? 'missing' : live(l.vrm.ram.out)),
      }),
    );
  }
  if (runs.some((r) => r.id === 'sysfan')) {
    out.push(
      plate({
        id: 'node.hub',
        r: FAN_HUB,
        z: i.hubZ,
        watts: (l) => l.cable.get('sysfan') ?? 0,
        state: (l) => (l.missing('sysfan') ? 'missing' : live(l.cable.get('sysfan') ?? 0)),
      }),
    );
  }
  return out;
}

/**
 * The nodes that are places: the **source** (the wall socket) and the **hubs** (the supply is a part, it glows as its own skin). A hub is out (`missing`) when
 * the cable that feeds it is.
 */
export function nodes(i: ShapeIn, runs: readonly CableRun[]): PowerNode[] {
  return [...wallNodes(i, runs), ...hubNodes(i, runs)];
}
