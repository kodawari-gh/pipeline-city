// The board's copper that carries power, for the power lens's shape (`net.ts`).
import type { Rect } from '@/core/render/camera';
import type { V3 } from '@/core/render/three/rope';
import type { Snapshot } from '@/worker/protocol';
import { GEO } from '../../layout/layout';
import { atx12vSlots, pcieFeed } from '../../layout/pins';
import * as routes from '../../wiring/routes';
import type * as ledger from './ledger';
import type { PowerLine, ShapeIn } from './net';

/** Half-widths of the board's lines, in units: the board's copper is finer than a cable; a branch feeds one part. */
const W_TRACE = 22,
  W_BRANCH = 14;
/** How far over the board's face the traces' lines lie, and how far the shader lifts them toward the eye besides. */
const TRACE_LIFT = 10,
  LIFT_TRACE = 70;

/** One trace, in layout units (y down). */
interface Trace {
  id: string;
  pts: readonly routes.Pt[];
  watts: (l: ledger.Ledger) => number;
  branch?: boolean;
}

type Push = (t: Trace) => void;

const offBoard = (r: Rect): boolean =>
  r.x > GEO.bd.x + GEO.bd.w || r.x + r.w < GEO.bd.x || r.y > GEO.bd.y + GEO.bd.h || r.y + r.h < GEO.bd.y;

const busOf = (i: ShapeIn, id: routes.BusKind): routes.Bus | undefined => i.buses.find((b) => b.id === id);

/** A part with no trace of its own: the strip beside the 24-pin, then across to the part. */
function strip(r: Rect): readonly routes.Pt[] {
  const a = atx12vSlots(GEO.atx),
    xv = GEO.atx.x - 40,
    cy = r.y + r.h / 2;
  const way: routes.Pt[] = [
    [a[0], a[1]],
    [xv, a[1]],
    [xv, cy],
    [r.x + r.w / 2, cy],
  ];
  return routes.roundedPath(way, 60, 30);
}

const cpu = (l: ledger.Ledger): number => l.cable.get('cpu') ?? 0;
const ram = (l: ledger.Ledger): number => l.kinds.get('ram')?.w ?? 0;

/** The 8-pin's pins onto the input rail, then each phase's output down into the package. */
function cpuTraces(i: ShapeIn, push: Push): void {
  for (const [k, l] of (busOf(i, 'pwrcpu')?.lanes ?? []).entries()) {
    push({ id: `trace.pwrcpu.${k}`, pts: l.pts, watts: k === 0 ? cpu : (q) => cpu(q) / 4, branch: k > 0 });
  }
  const core = busOf(i, 'vcore')?.lanes ?? [];
  for (const [k, l] of core.entries()) {
    push({ id: `trace.vcore.${k}`, pts: l.pts, watts: (q) => cpu(q) / core.length, branch: true });
  }
}

/** The 24-pin's 12 V to the memory regulator, its output along the DIMM sockets, and a drop into every stick. */
function ramTraces(i: ShapeIn, push: Push): void {
  const line = busOf(i, 'vdimm'),
    lanes = line?.lanes ?? [];
  for (const [k, l] of (busOf(i, 'pwr12')?.lanes ?? []).entries()) {
    push({ id: `trace.pwr12.${k}`, pts: l.pts, watts: ram });
  }
  for (const [k, l] of lanes.entries()) {
    push({ id: `trace.vdimm.${k}`, pts: l.pts, watts: (q) => (ram(q) / lanes.length) * 2 });
  }
  for (const d of i.s.devices) {
    const drop = d.kind === 'ram' ? line?.taps?.find((t) => t.key === d.slot)?.lanes[0] : undefined;
    if (drop) {
      push({ id: `trace.vdimm.${d.slot}`, pts: drop.pts, watts: (l) => l.board.get(d.id) ?? 0, branch: true });
    }
  }
}

/**
 * A card in a PCIe slot: the slot rail's trace from the 24-pin to the x16 slot's tab (`pwrpcie`), and on along the slot; the other slots ride the strip beside
 * the connector. Null: the board has no such slot.
 */
function cardFeed(i: ShapeIn, slot: string): readonly routes.Pt[] | null {
  const k = Number(/^pcie(?<num>\d+)$/u.exec(slot)?.groups?.['num'] ?? -1),
    rail = GEO.pcie[k];
  if (!rail) {
    return null;
  }
  const f = pcieFeed(rail),
    trace = busOf(i, 'pwrpcie')?.lanes[k];
  if (!trace) {
    return strip({ ...rail, y: f[1] - rail.h / 2 });
  }
  return k === 0 ? [...trace.pts, [rail.x + rail.w / 2, f[1]]] : trace.pts;
}

/** An M.2 drive: the branch trace into its socket's power patch (`pwrpcie`, after the slots'), the lens's own run if the board has none. */
function driveFeed(i: ShapeIn, slot: string, r: Rect): readonly routes.Pt[] {
  const k = Number(/^m2(?<num>\d+)$/u.exec(slot)?.groups?.['num']);
  return busOf(i, 'pwrpcie')?.lanes[GEO.pcie.length + k]?.pts ?? strip(r);
}

/** The run to one part's slot, or null when it has none. */
function feedOf(i: ShapeIn, d: Snapshot['devices'][number], r: Rect): readonly routes.Pt[] | null {
  if (d.kind === 'gpu' || d.kind === 'npu' || d.kind === 'nic') {
    return cardFeed(i, d.slot);
  }
  if (d.kind === 'storage' && /^m2\d+$/u.test(d.slot)) {
    return driveFeed(i, d.slot, r);
  }
  return d.kind === 'tpm' ? strip(r) : null;
}

/** A branch to each part on the board (a SATA drive has none: its lead brings it all). */
function partTraces(i: ShapeIn, push: Push): void {
  const sata = new Set(i.s.storage.filter((d) => d.slot.startsWith('sata')).map((d) => d.slot));
  for (const d of i.s.devices) {
    const r = i.slots.get(d.slot);
    if (!r || offBoard(r) || sata.has(d.slot)) {
      continue;
    }
    const pts = feedOf(i, d, r);
    if (pts) {
      push({ id: `feed.${d.slot}`, pts, watts: (l) => l.board.get(d.id) ?? 0, branch: true });
    }
  }
}

/** The board's copper that carries power, as lines in world space: the 8-pin to the CPU, the 24-pin to the memory and the slots, and a branch to each part. */
export function traces(i: ShapeIn): PowerLine[] {
  const out: PowerLine[] = [],
    z = i.boardZ + TRACE_LIFT;
  const push: Push = ({ id, pts, watts, branch = false }) => {
    if (pts.length < 2) {
      return;
    }
    out.push({
      id,
      cable: '',
      kind: 'trace',
      fade: 0,
      pts: pts.map(([x, y]): V3 => [x, -y, z]),
      width: branch ? W_BRANCH : W_TRACE,
      lift: LIFT_TRACE,
      branch,
      tone: 'use',
      watts,
      state: (l) => (watts(l) > 0.05 ? 'on' : 'idle'),
    });
  };
  const kinds = new Set(i.s.devices.map((d) => d.kind));
  if (!kinds.has('psu')) {
    return out;
  }
  if (kinds.has('cpu')) {
    cpuTraces(i, push);
  }
  if (kinds.has('ram')) {
    ramTraces(i, push);
  }
  partTraces(i, push);
  return out;
}
