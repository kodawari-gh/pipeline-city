// Where each instruction is drawn at a moment of the replay (see diemotion.ts): in the block of its stage, or gliding along the die's own
// wires to the block of the next one.

import type { CpuPlan, Pt } from '../core/cpuplan';
import type { Hosts } from './motionhosts';
import { centre, pointAt, stepRoute, wirePoint } from './motionroute';
import type { ChipState, Placed, PlayWindow, PreparedRow, Route } from './motiontypes';
import { nth } from '@/features/board/render/wiring/lane';

const smooth = (t: number) => t * t * (3 - 2 * t);

/** The die the chips are drawn on. */
interface Board {
  plan: CpuPlan;
  hosts: Hosts;
}

/** One instruction's step from the cycle shown to the next. */
interface Step {
  board: Board;
  row: PreparedRow;
  /** The cycle shown, and the number of cycles of the window. */
  k: number;
  n: number;
  /** The stage codes at the cycle shown and at the next one, and how far along the step is (eased). */
  a: string;
  b: string;
  e: number;
  /** What the chip carries wherever it is. */
  base: Omit<ChipState, 'x' | 'y' | 'scale' | 'alpha' | 'host'>;
}

/** The block the instruction is in at cycle `k`, in stage `ch`. */
const hostAt = ({ board, row }: Step, ch: string, k: number): Placed | null =>
  board.hosts.host(ch, nth(row.lanes, k), row);

/** A chip standing still in the middle of block `h`. */
function still({ base }: Step, h: Placed): ChipState {
  const [x, y] = centre(h.block);
  return { ...base, x, y, scale: 1, alpha: 1, host: h.block.id };
}

/** About to enter: it fades in where it will be. */
function entering(s: Step): ChipState | null {
  if (s.b === ' ' || s.b === 'x') {
    return null;
  }
  const h = hostAt(s, s.b, s.k + 1);
  if (h?.visible !== true) {
    return null;
  }
  return { ...still(s, h), scale: 0.7 + 0.3 * s.e, alpha: s.e };
}

/** The last cycle before cycle `k` at which the instruction was in a stage, and the stage; null when it never was. */
function lastSeen(codes: string, k: number): { ch: string; k: number } | null {
  for (let j = k - 1; j >= 0; j--) {
    const ch = codes.charAt(j);
    if (ch !== ' ' && ch !== 'x') {
      return { ch, k: j };
    }
  }
  return null;
}

/** Flushed: stays where it was last seen, red, and goes. */
function flushed(s: Step): ChipState | null {
  const seen = lastSeen(s.row.codes, s.k);
  const h = seen ? hostAt(s, seen.ch, seen.k) : null;
  if (h?.visible !== true) {
    return null;
  }
  const [x, y] = centre(h.block);
  return { ...s.base, x, y: y + 14 * s.e, scale: 1 - 0.4 * s.e, alpha: 1 - s.e, flushed: true, host: h.block.id };
}

/** Done: slides into the register file (or fades where it is, when the die has none). */
function leaving(s: Step, ha: Placed): ChipState | null {
  const { board, a, e } = s;
  const { exit } = board.hosts;
  const more = s.k + 1 < s.n;
  if ((a === 'W' || a === 'C') && exit && more) {
    const rt = stepRoute(board.plan, { from: ha.block.id, to: exit.id }, 1);
    const [x, y] = rt ? pointAt(rt.pts, e * (rt.links.length > 0 ? 1 : 0.4)) : centre(ha.block);
    return { ...s.base, x, y, scale: 1 - 0.35 * e, alpha: ha.visible ? 1 - e : 0, host: ha.block.id };
  }
  return ha.visible ? { ...still(s, ha), alpha: more ? 1 - e : 1 } : null;
}

/** Waits here; in an in-order engine that is a stall. */
function waiting(s: Step, ha: Placed): ChipState | null {
  if (!ha.visible) {
    return null;
  }
  const { board, row, a, e, k } = s;
  // past the last cycle of the window there is no next lane: `e` is 0 there, so where the chip would go does not show
  const hs = board.hosts.host(a, row.lanes[k + 1] ?? nth(row.lanes, k), row);
  const ca = centre(ha.block);
  const cs = hs && hs.block.id !== ha.block.id ? centre(hs.block) : ca;
  return {
    ...still(s, ha),
    x: ca[0] + (cs[0] - ca[0]) * e,
    y: ca[1] + (cs[1] - ca[1]) * e,
    stalled: !board.hosts.ooo && (a === 'D' || a === 'F' || a === 'M'),
  };
}

/** The point a fraction `e` of the way from one block's middle to another's: along the route between them, if it has a length. */
function between(rt: Route | null, [ca, cb]: [Pt, Pt], e: number): Pt {
  if (rt && rt.len > 0) {
    return pointAt(rt.pts, e);
  }
  return [ca[0] + (cb[0] - ca[0]) * e, ca[1] + (cb[1] - ca[1]) * e];
}

/** Moves to the block of its next stage. */
function moving(s: Step, ha: Placed): ChipState | null {
  const hb = hostAt(s, s.b, s.k + 1);
  if (!hb) {
    return ha.visible ? still(s, ha) : null;
  }
  const { e } = s;
  const alpha = (ha.visible ? 1 - e : 0) + (hb.visible ? e : 0);
  if (alpha <= 0.01) {
    return null;
  }
  const rt = stepRoute(s.board.plan, { from: ha.block.id, to: hb.block.id });
  const wp = rt ? wirePoint(rt, e) : null;
  const [x, y] = between(rt, [centre(ha.block), centre(hb.block)], e);
  return {
    ...s.base,
    x,
    y,
    scale: 1 - 0.12 * Math.sin(Math.PI * e),
    alpha: Math.min(1, alpha),
    host: e < 0.5 ? ha.block.id : hb.block.id,
    from: ha.block.id,
    to: hb.block.id,
    wx: wp?.[0],
    wy: wp?.[1],
  };
}

/** The chip of one instruction on its step, or null when it does not show. */
function chipOf(s: Step): ChipState | null {
  if (s.a === ' ') {
    return entering(s);
  }
  if (s.a === 'x') {
    return flushed(s);
  }
  const ha = hostAt(s, s.a, s.k);
  if (!ha) {
    return null;
  }
  if (s.b === ' ') {
    return leaving(s, ha);
  }
  if (s.b === 'x') {
    return ha.visible ? still(s, ha) : null;
  }
  return s.b === s.a ? waiting(s, ha) : moving(s, ha);
}

/** Every chip of window `w` at time `tau` (cycles into the window). */
export function chipsAt(board: Board, w: PlayWindow, tau: number): ChipState[] {
  const k = Math.min(w.n - 1, Math.floor(tau));
  const e = smooth(k >= w.n - 1 ? 0 : tau - k);
  const out: ChipState[] = [];
  for (const row of w.rows) {
    const a = row.codes.charAt(k),
      b = k + 1 < w.n ? row.codes.charAt(k + 1) : a;
    const base: Step['base'] = {
      key: `${w.seq}:${row.id}`,
      id: row.id,
      op: row.op,
      text: row.text,
      stalled: false,
      flushed: false,
      pc: row.pc,
      word: row.word,
      stage: a === ' ' ? b : a,
      next: b === ' ' ? a : b,
      e,
    };
    const chip = chipOf({ board, row, k, n: w.n, a, b, e, base });
    if (chip) {
      out.push(chip);
    }
  }
  return out;
}
