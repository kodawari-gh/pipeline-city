import type { Rect } from '../../cpu/render/core/cpuplan';
import { must } from '../../cpu/sim/must';
import type { NpuBlock } from './npuplan';
import { ctlGeom, descGeom, hostGeom } from './npugeom';
import type * as npugeomTypes from './npugeom';
import { hex, operand, wave } from './npushow';
import type * as npushowTypes from './npushow';
import { arrayLive } from './npulivearray';
import { cardMemLive, postLive, tilesLive } from './npulivework';

// The live layer of the AI card's die: what each block lights and says now (this file: the dispatch, the link, the registers and the descriptor queue).

type CtlRow = npugeomTypes.CtlRow;
type DescGeom = npugeomTypes.DescGeom;
type LiveDraw = npushowTypes.LiveDraw;
type NpuLive = npushowTypes.NpuLive;
type NpuShow = npushowTypes.NpuShow;

const OP_NAMES = ['', 'LOAD', 'MATMUL', 'MACC', 'BIAS', 'RELU', 'STORE', 'LAYER'] as const;
const FAULT_NAMES = ['', 'BAD LAUNCH', 'STEP FAULT'] as const;

/** A small value in a register or a row. */
const num = ({ out }: LiveDraw, r: Rect, t: string): void => {
  out.texts.push({ rect: r, top: t, small: true, ink: true });
};

/** Which way the lanes carry a word now: the launch comes in on the transmit lanes of the host, the answer goes out on the receive ones; so does a word the CPU just wrote or read. */
function laneDir({ phase, touch }: NpuShow): 'in' | 'out' | null {
  if (phase === 'in' || phase === 'out') {
    return phase;
  }
  if (touch && touch.fresh > 0.05) {
    return touch.store ? 'in' : 'out';
  }
  return null;
}

function clockLane({ s, out }: LiveDraw, cells: readonly Rect[]): void {
  for (const [j, r] of cells.entries()) {
    if ((j + Math.floor(s.ms / 160)) % 2 === 0) {
      out.lit.push({ rect: r, color: 'alu', a: s.busy ? 0.7 : 0.28 });
    }
  }
}

function dataLane({ s, out }: LiveDraw, cells: readonly Rect[], { dir, k }: { dir: 'in' | 'out'; k: number }): void {
  for (const [j, r] of cells.entries()) {
    const jj = dir === 'in' ? j : 9 - j;
    if (Math.floor(wave(s.ms, jj + k) * 3) === 2) {
      out.lit.push({ rect: r, color: 'mul', a: 0.8 });
    }
  }
}

/** What the note under the link says. */
function linkNote({ phase, busy, touch }: NpuShow): string {
  if (phase === 'in') {
    return 'launch in';
  }
  if (phase === 'out') {
    return 'answer out';
  }
  if (busy) {
    return 'working';
  }
  if (touch && touch.fresh > 0.05) {
    return touch.store ? 'cpu writes' : 'cpu reads';
  }
  return 'idle';
}

function hostLive(d: LiveDraw): void {
  const { s, out } = d,
    q = hostGeom(d.a),
    dir = laneDir(s);
  for (const [k, p] of q.pins.entries()) {
    if (p.name === 'clk') {
      clockLane(d, p.cells);
    } else if (dir !== null && p.name.startsWith(dir === 'in' ? 'tx' : 'rx')) {
      dataLane(d, p.cells, { dir, k });
    }
  }
  if (s.phase === 'in' || s.phase === 'out') {
    out.lit.push({ rect: { ...q.meter, w: q.meter.w * s.progress }, color: 'mul', a: 0.75 });
  }
  // (on the right of the note's line: its left half says how long a hop takes)
  out.texts.push({
    rect: { ...q.note, x: q.note.x + q.note.w * 0.5, w: q.note.w * 0.5 },
    small: true,
    ink: true,
    fit: 12,
    top: linkNote(s),
  });
}

/** What register row `k` of the control block reads. */
function registerText(s: NpuShow, k: number): string {
  const word = [0, s.descAt, s.count, s.cycles, s.fault, s.grid];
  if (k === 1) {
    return `0x${hex(must(word[k], 'register'), 4)}`;
  }
  return k === 5 ? `${s.grid} x ${s.grid}` : String(word[k]);
}

function registerRow(d: LiveDraw, row: CtlRow, k: number): void {
  const { s, out } = d;
  if (s.phase === 'in' && k <= 2) {
    out.lit.push({ rect: row.value, color: 'st', a: 0.25 + 0.2 * wave(s.ms, k) });
  }
  if (k === 4 && s.fault !== 0) {
    out.lit.push({ rect: row.value, color: 'bad', a: 0.35 });
  }
  num(d, row.value, registerText(s, k));
}

function ctlLive(d: LiveDraw): void {
  const { s, out } = d,
    rows = ctlGeom(d.a),
    status = must(rows[0], 'status row'),
    on = [s.busy, s.error, s.done, true];
  for (const [j, r] of status.chips.entries()) {
    if (on[j] === true) {
      out.lit.push({ rect: r, color: j === 1 ? 'bad' : 'st', a: 0.7 });
    }
  }
  // the register the CPU just wrote or read lights (the command and the status share the first row)
  const { touch } = s;
  if (touch && touch.reg >= 0 && touch.fresh > 0.05) {
    out.lit.push({
      rect: must(rows[touch.reg], 'register row').value,
      color: touch.store ? 'br' : 'alu',
      a: 0.55 * touch.fresh,
      ring: false,
    });
  }
  for (const [k, row] of rows.entries()) {
    if (k > 0) {
      registerRow(d, row, k);
    }
  }
  if (s.error && s.fault !== 0) {
    out.texts.push({
      rect: { ...status.value, y: status.y + status.h + 1, h: 8 },
      top: FAULT_NAMES[s.fault] ?? '',
      small: true,
      ink: true,
      fit: 12,
    });
  }
}

/** Light row `k` of the queue: the one in progress (with a bar of how far it is), or one that is done. */
function descLight({ s, out, step }: LiveDraw, row: Rect, k: number): void {
  const cur = k === s.index && s.phase !== 'idle',
    done = s.index > k || (s.index === k && step === null && s.phase === 'out') || (s.done && s.phase === 'idle');
  if (cur) {
    out.lit.push({ rect: row, color: 'br', a: 0.55 + 0.2 * wave(s.ms, 0) });
  } else if (done) {
    out.lit.push({ rect: row, color: 'st', a: 0.16 });
  }
  if (cur && s.step) {
    out.lit.push({
      rect: { ...row, w: row.w * s.step.progress, y: row.y + row.h - 2, h: 2 },
      color: 'br',
      a: 0.95,
    });
  }
}

/** The operation and the two operands of a row of the queue. */
function descText(d: LiveDraw, r: DescGeom['rows'][number], e: NpuShow['list'][number]): void {
  num(d, r.op, OP_NAMES[e.op] ?? `OP ${e.op}`);
  const x = operand(e.op, 'a', e.a),
    y = operand(e.op, 'b', e.b);
  if (x !== '') {
    num(d, r.a, x);
  }
  if (y !== '') {
    num(d, r.b, y);
  }
}

/** The line under the queue: how much of the list is on show. */
function descFoot({ count, list }: NpuShow): { top: string; fit: number } {
  if (count <= 0) {
    return { top: 'no list yet', fit: 12 };
  }
  const top = count > list.length ? `${list.length} of ${count} shown` : `${count} descriptor${count === 1 ? '' : 's'}`;
  return { top, fit: 16 };
}

function descLive(d: LiveDraw): void {
  const q = descGeom(d.a);
  for (const [k, e] of d.s.list.entries()) {
    const r = q.rows[k];
    if (r) {
      descLight(d, r.row, k);
      descText(d, r, e);
    }
  }
  d.out.texts.push({ rect: q.foot, ...descFoot(d.s), small: true, ink: true });
}

const LIVE: Readonly<Partial<Record<NpuBlock['kind'], (d: LiveDraw) => void>>> = {
  host: hostLive,
  ctl: ctlLive,
  desc: descLive,
  tiles: tilesLive,
  array: arrayLive,
  post: postLive,
  cardmem: cardMemLive,
};

/** What a block shows now: the rectangles to light and the texts to put in them. */
export function npuLive(b: Pick<NpuBlock, 'kind' | 'rect'>, a: Rect, s: NpuShow): NpuLive {
  const out: NpuLive = { texts: [], lit: [] };
  LIVE[b.kind]?.({ a, s, out, step: s.phase === 'run' ? s.step : null });
  return out;
}
