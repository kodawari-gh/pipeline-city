// Reading a window of the trace (see diemotion.ts): making it ready to play, and what happens at a cycle of it.

import type { StoredSnap, TraceSnap } from '../../sim/pipesnap';
import { StoreReplay } from './motionstore';
import type { BeatEvent, NowRow, PlayWindow, PreparedRow } from './motiontypes';
import { nth } from '@/features/board/render/wiring/lane';

/** The lane of an instruction in a stage at cycle `k`: its rank among the instructions in that stage that cycle, oldest first. */
function rankLanes(rows: PreparedRow[], k: number): void {
  const seen = new Map<string, number>();
  for (const r of rows) {
    const ch = r.codes.charAt(k);
    if (ch === ' ') {
      continue;
    }
    const lane = seen.get(ch) ?? 0;
    seen.set(ch, lane + 1);
    r.lanes[k] = lane;
  }
}

/** A window of the trace, ready to play; `seq` numbers the windows in the order they are shown. */
export function prepare(seg: TraceSnap, seq: number, stored?: StoredSnap): PlayWindow {
  const rows: PreparedRow[] = seg.rows.map((r) => ({
    id: r.id,
    pc: r.pc ?? 0,
    word: r.word ?? 0,
    op: r.text.split(' ')[0] ?? '',
    text: r.text,
    codes: r.codes,
    lanes: Array.from({ length: r.codes.length }, () => 0),
  }));
  for (let k = 0; k < seg.n; k++) {
    rankLanes(rows, k);
  }
  return { seq, end: seg.end, n: seg.n, rows, store: stored ? new StoreReplay(stored) : null };
}

/** The engine cycle shown `tau` cycles into window `w`. */
export const cycleAt = (w: PlayWindow, tau: number): number => w.end - w.n + 1 + Math.floor(Math.min(tau, w.n - 1));

/** What enters a stage at the start of cycle `k` of a window. */
export function beatsAt(w: PlayWindow, k: number, ooo: boolean): BeatEvent[] {
  const out: BeatEvent[] = [];
  for (const r of w.rows) {
    const a = r.codes.charAt(k);
    if (a === ' ') {
      continue;
    }
    const prev = k > 0 ? r.codes.charAt(k - 1) : ' ';
    if (a === prev) {
      continue;
    }
    let j = k;
    while (j < w.n && r.codes.charAt(j) === a) {
      j++;
    }
    const dwell = j - k;
    out.push({
      to: a,
      lane: nth(r.lanes, k),
      op: r.op,
      id: r.id,
      miss: a === 'M' && !ooo && dwell > 1,
      dwell,
      cycle: w.end - w.n + 1 + k,
      text: r.text,
      pc: r.pc,
    });
  }
  return out;
}

/** What every instruction is doing at cycle `k` of a window: its stage code. Oldest first. */
export function rowsAt(w: PlayWindow, k: number, ooo: boolean): NowRow[] {
  const out: NowRow[] = [];
  for (const r of w.rows) {
    const ch = r.codes.charAt(k);
    if (ch === ' ' || ch === 'x') {
      continue;
    }
    const same = k > 0 && r.codes.charAt(k - 1) === ch;
    out.push({
      id: r.id,
      op: r.op,
      ch,
      text: r.text,
      pc: r.pc,
      word: r.word,
      lane: nth(r.lanes, k),
      fresh: !same,
      stalled: !ooo && same && (ch === 'D' || ch === 'F' || ch === 'M'),
    });
  }
  return out;
}
