// The power lens's net (docs/render/power.md): every run of power the lens draws, as lines in the machine's own space, and what the watts do to them. Two steps.
// `powerShape` is the machine as built (the real cables' strands from `Machine3D.cableRuns`, the board's own traces, the hidden runs behind the tray, a ring for
// each socket): it changes only when a cable, a part or the board does. `powerDraw` is one snapshot on that shape: each line's place on the power scale, its
// state, the parts' glow and the words. Pure: no Three, no DOM, so it is tested alone (`net.test.ts`).
// The board's copper is `traces.ts`, the places `nodes.ts`, the words `tags.ts`.
/* oxlint-disable import/max-dependencies -- the net is the one place that joins the cables, the copper, the places and the words */
import type { Snapshot } from '@/worker/protocol';
import type { Rect } from '@/core/render/camera';
import type { V3 } from '@/core/render/three/rope';
import * as powerscale from '@/core/render/three/powerscale';
import { getSpec } from '@/features/board/sim/specs';
import type * as routes from '../../wiring/routes';
import type { AirTag } from '../air/airtags';
import type { PsuBay } from '../air/plan';
import type * as ledger from './ledger';
import { MAINS, nodes } from './nodes';
import type { CableRun } from './runs';
import { tagsOf } from './tags';
import { traces } from './traces';

/** Half-widths of a cable's lines, in units (23000 a metre): a cable's glow reaches past its sleeve; a run the machine does not show is a thread. */
const W_CABLE = 17,
  W_GHOST = 11;
/** How long the stub of a hidden run is, units (about 6 cm). */
const STUB = 1500;
/** How far a cable's light is lifted clear of its sleeve. */
const LIFT_CLEAR = 14;

/** One run of power. */
export interface PowerLine {
  id: string;
  /** The cable it is part of (a held cable's lines are hidden: the hand draws its own), '' for a trace on the board. */
  cable: string;
  /** `cable`: a strand of a real cable; `trace`: copper on the board; `ghost`: the run of a cable the machine does not model (behind the tray, from the supply): a short stub of it, drawn dim and through the parts. */
  kind: 'cable' | 'trace' | 'ghost';
  /** A stub fades in along this length (units, from its first point), toward the cable it ends in. 0: the line does not fade. */
  fade: number;
  /** In the order the power goes. */
  pts: V3[];
  /** Half the width, in units. */
  width: number;
  /** How far toward the eye the line is lifted (units): out of its cable's sleeve, off the board's face. */
  lift: number;
  /** A thin branch (the feed to one part). */
  branch: boolean;
  /** Whose power it carries: the mains from the wall is a source's, the rest is what the parts use. */
  tone: powerscale.Role;
  /** What it carries and in which state, by the ledger. */
  watts: (l: ledger.Ledger) => number;
  state: (l: ledger.Ledger) => ledger.FlowState;
}

/** A ring on a cable's socket: drawn while the cable is out. */
interface PowerRing {
  id: string;
  cable: string;
  at: V3;
  r: number;
}

/**
 * A node that is a place, not a line: a flat plate of light lying where the thing is (the regulators and the fan hub on the board, the wall socket). Its colour is its
 * role (a hub is cyan, a source white), its brightness what passes through it.
 */
export interface PowerNode {
  id: string;
  role: powerscale.Role;
  /** Its centre and its half-extents along its own x and y (world vectors): the plate lies in the plane they span. */
  at: V3;
  ex: V3;
  ey: V3;
  /** The radius of its corners, units. */
  round: number;
  /** What passes through it (W), by the ledger, and its state. */
  watts: (l: ledger.Ledger) => number;
  state: (l: ledger.Ledger) => ledger.FlowState;
}

export interface PowerShape {
  lines: PowerLine[];
  rings: PowerRing[];
  nodes: PowerNode[];
  /** Where each cable's plug seats, by cable id. */
  seats: ReadonlyMap<string, V3>;
  /** Where the PC's cord leaves the wall, where the monitor's cord ends, and where the fan hub's cord leaves the board (null: no such cable). */
  wall: V3 | null;
  monitor: V3 | null;
  hub: V3 | null;
  psu: PsuBay | null;
  /** Where the wall's words start, when they are not over the plug (the studio's tall plate: beside it). */
  wallWords?: V3;
}

export interface ShapeIn {
  s: Snapshot;
  runs: readonly CableRun[];
  buses: readonly routes.Bus[];
  slots: ReadonlyMap<string, Rect>;
  psu: PsuBay | null;
  /** The z of the board's face, and of the fan hub's face on the tray. */
  boardZ: number;
  hubZ: number;
  /**
   * The wall socket's plate, and how far over the plugs' seat it lies: its half-extents beyond the outermost plugs' middles, across and up (the default is the room's
   * loose socket), or the whole plate (`box`: its middle and half-extents, the world's: the studio's real plate, a Swiss triple socket).
   */
  outlet?: { lift: number } & (
    { padX: number; padY: number } | { box: { x: number; y: number; hx: number; hy: number } }
  );
}

/** The cables that carry no power. */
const DATA = new Set(['video', 'lan']);

/** The size of a ring round a cable's socket, units: by cable, then a card's lead, then the rest. */
const RING_SIZE: Readonly<Record<string, number>> = { atx: 420, pcmains: 340, monmains: 340, cpu: 300 };
const PCIE_RING = 260,
  FAN_RING = 170;
const ringSize = (id: string): number => RING_SIZE[id] ?? (id.startsWith('pcie') ? PCIE_RING : FAN_RING);

/** What the lines of one cable share. */
type Look = Pick<PowerLine, 'cable' | 'tone' | 'watts' | 'state'>;

/** The strands of a real cable. */
function strandLines(r: CableRun, look: Look): PowerLine[] {
  // (the light is as wide as the sleeve it runs in, lifted clear of it)
  const width = Math.max(W_CABLE, r.r * 0.75),
    lift = r.r + LIFT_CLEAR;
  return r.strands.flatMap((pts, k): PowerLine[] =>
    pts.length > 1 ? [{ ...look, id: `${r.id}#${k}`, kind: 'cable', fade: 0, pts, width, lift, branch: false }] : [],
  );
}

/**
 * A cable from the supply comes in behind the tray, a run the machine does not show: each strand goes on past its first point for a short stub, the way it was
 * heading, fading away from the cable. (Drawn on to the supply it would cross the case in straight lines that are nobody's cable.)
 */
function ghostLines(r: CableRun, look: Look): PowerLine[] {
  const width = Math.max(W_GHOST, r.r * 0.5);
  return r.strands.flatMap((pts, k): PowerLine[] => {
    const [p, q] = pts;
    if (!p || !q) {
      return [];
    }
    const d: V3 = [p[0] - q[0], p[1] - q[1], p[2] - q[2]],
      len = Math.hypot(d[0], d[1], d[2]);
    if (!(len > 1e-3)) {
      return [];
    }
    const back: V3 = [p[0] + (d[0] / len) * STUB, p[1] + (d[1] / len) * STUB, p[2] + (d[2] / len) * STUB];
    return [{ ...look, id: `${r.id}~${k}`, kind: 'ghost', fade: STUB, pts: [back, p], width, lift: 0, branch: false }];
  });
}

/** A cable's lines: its strands, and the stubs of a cable from the supply. */
function runLines(r: CableRun): PowerLine[] {
  // (a cable carries what the ledger says of it: a drive's lead is `<id>:power`, the rest by the sim's id)
  const look: Look = {
    cable: r.id,
    tone: MAINS.has(r.id) ? 'source' : 'use',
    watts: (l) => l.cable.get(r.id) ?? 0,
    state: (l) => l.state(r.id),
  };
  return [...strandLines(r, look), ...(r.fed ? ghostLines(r, look) : [])];
}

/** Where the cords the words hang on start and end. */
function cordEnds(runs: readonly CableRun[]): Pick<PowerShape, 'wall' | 'monitor' | 'hub'> {
  const run = (id: string): CableRun | undefined => runs.find((r) => r.id === id);
  const first = (id: string): V3 | null => run(id)?.strands[0]?.[0] ?? null;
  return {
    wall: first('pcmains'),
    monitor: run('monmains')?.strands.at(-1)?.at(-1) ?? null,
    hub: first('sysfan'),
  };
}

/** The studio's plate is a real one, with a plug in each half: its words start beside it, not over the plugs. */
function wallWordsOf(i: ShapeIn, ns: readonly PowerNode[]): Pick<PowerShape, 'wallWords'> {
  const plate = i.outlet ? ns.find((n) => n.id === 'node.wall') : undefined;
  return plate ? { wallWords: [plate.at[0] + plate.ex[0] + 260, plate.at[1] + 260, plate.at[2] + 120] } : {};
}

/** The machine as built: the lines the lens draws and the rings on the sockets. */
export function powerShape(i: ShapeIn): PowerShape {
  const runs = i.runs.filter((r) => !DATA.has(r.id));
  const ns = nodes(i, runs);
  return {
    lines: [...runs.flatMap((r) => runLines(r)), ...traces(i)],
    rings: runs.map((r) => ({ id: `${r.id}.ring`, cable: r.id, at: r.seat.at, r: ringSize(r.id) })),
    nodes: ns,
    seats: new Map(runs.map((r) => [r.id, r.seat.at])),
    ...cordEnds(runs),
    psu: i.psu,
    ...wallWordsOf(i, ns),
  };
}

/** A part's box in the machine's space, or null. */
export type BoxOf = (id: string) => { min: V3; max: V3 } | null;

/** What a snapshot does to the shape. */
export interface PowerDraw {
  /** Per line (the shape's order): its place on the power scale, 0 to 1. */
  level: Float32Array;
  /** Per line: 0 idle, 1 on, 2 missing. */
  state: Uint8Array;
  /** Per ring: is its cable out? */
  open: Uint8Array;
  /** Per plate (`shape.nodes`): its place on the scale, 0 to 1, and its state, 0 idle, 1 on, 2 missing. */
  nodeLevel: Float32Array;
  nodeState: Uint8Array;
  /** The words. */
  tags: AirTag[];
  /** Each part's place on the scale, by device id, and the parts that glow red (the supply, over its budget). */
  parts: Map<string, number>;
  /** The power parts' roles, by device id: the supply hands the power on, the parts that draw use it. A part with no draw (a heatsink, a radiator) has none. */
  roles: Map<string, powerscale.Role>;
  warn: Set<string>;
  /** The draw at the top of the scale, W. */
  refW: number;
}

const CODE: Record<ledger.FlowState, number> = { idle: 0, on: 1, missing: 2 };

/** Each line's or plate's place on the scale and its state code. */
function lit(
  items: readonly Pick<PowerLine, 'watts' | 'state'>[],
  l: ledger.Ledger,
): { level: Float32Array; state: Uint8Array } {
  const level = new Float32Array(items.length),
    state = new Uint8Array(items.length);
  for (const [k, item] of items.entries()) {
    const st = item.state(l);
    state[k] = CODE[st];
    level[k] = st === 'on' ? powerscale.levelOf(item.watts(l), l.refW) : 0;
  }
  return { level, state };
}

/** The supply hands the power on; a part with a rating draws it; a heatsink, a radiator and a board draw nothing and are no node. */
function rolesOf(s: Snapshot): Map<string, powerscale.Role> {
  const roles = new Map<string, powerscale.Role>();
  for (const d of s.devices) {
    if (d.kind === 'psu') {
      roles.set(d.id, 'hub');
    } else {
      const spec = getSpec(d.spec);
      if (spec && spec.idleW + spec.loadW > 0) {
        roles.set(d.id, 'use');
      }
    }
  }
  return roles;
}

/** One snapshot, as a ledger, on the shape. `box`: a part's box, where its draw is written. */
export function powerDraw(shape: PowerShape, s: Snapshot, draws: { l: ledger.Ledger; box: BoxOf }): PowerDraw {
  const { l } = draws,
    lines = lit(shape.lines, l),
    plates = lit(shape.nodes, l);
  return {
    level: lines.level,
    state: lines.state,
    open: Uint8Array.from(shape.rings, (r) => (l.missing(r.cable) ? 1 : 0)),
    nodeLevel: plates.level,
    nodeState: plates.state,
    tags: tagsOf(shape, draws),
    parts: new Map([...l.part].map(([id, w]) => [id, powerscale.levelOf(w, l.refW)])),
    roles: rolesOf(s),
    warn: new Set(l.tripped ? s.devices.filter((d) => d.kind === 'psu').map((d) => d.id) : []),
    refW: l.refW,
  };
}
