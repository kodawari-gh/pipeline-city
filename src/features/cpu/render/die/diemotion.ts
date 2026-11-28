import type { Block, CpuPlan } from '../core/cpuplan';
import type { StoredSnap, TraceSnap } from '../../sim/pipesnap';
import { chipsAt } from './motionchips';
import { Hosts } from './motionhosts';
import { clamp01 } from './motionroute';
import type { ChipState, Frame, Instr, NowRow, PlayWindow } from './motiontypes';
import { beatsAt, cycleAt, prepare, rowsAt } from './motionwindow';

export { Hosts, opClass } from './motionhosts';
export { packetsFor } from './motionpackets';
export { pointAt, routeBetween } from './motionroute';
export { regsRead, StoreReplay, type CacheView, type StoreEvent } from './motionstore';
export type { BeatEvent, ChipState, OpClass } from './motiontypes';

// How the die moves (docs/DIE.md "Motion"). Pure geometry and timing, no Pixi, so it is testable.
//
// A snapshot is a sampled instant and the engine runs 100 or more cycles between two of them, so the die cannot show the machine in real
// time. It plays back a *slow motion replay*: the last 24 cycles the engine ran (`TraceSnap`), one cycle every 1/CYCLES_PER_SEC seconds,
// every instruction gliding from block to block along the die's own wires, then the newest window when this one is over. Each cycle is
// long enough to watch: an instruction crosses the five stages in about a second, a stall is an instruction that waits, a flush is a row
// of red chips fading out.
//
// This file is the playback clock. Its parts: motionwindow (a window of the trace), motionchips (where each instruction is drawn),
// motionhosts (the blocks it visits), motionroute (the wires), motionstore (the stored state), motionpackets (the data that moves).

/** How fast the replay runs, in engine cycles per second of game time. */
export const CYCLES_PER_SEC = 4.5;
/** Seconds the old window takes to fade while the next one starts. */
const FADE_S = 0.5;
/** Cycles to hold the last frame of a window before the next window replaces it. */
const HOLD = 0.4;
/** Windows kept for the scrubber. */
const HISTORY = 120;

/** What the cycles passed in one update did. */
type Passed = Pick<Frame, 'applied' | 'beats' | 'tick'>;

export class Player {
  private cur: PlayWindow | null = null;
  private pending: PlayWindow | null = null;
  private seq = 0;
  private tau = 0;
  private lastNow = 0;
  private fadeFrom = -1e9;
  private fadeChips: ChipState[] = [];
  private readonly board: { plan: CpuPlan; hosts: Hosts };
  private lastShown = -1;
  /** The windows already seen, oldest first (the Trace panel's scrubber moves through them while the game is paused). */
  private history: { seg: TraceSnap; stored?: StoredSnap | undefined }[] = [];

  /** `lean`: only the beats and the writes are wanted, not where each instruction is drawn (`dietraffic.ts`): `chips` and `fading` stay empty. */
  constructor(
    readonly plan: CpuPlan,
    private readonly cyclesPerSec = CYCLES_PER_SEC,
    private readonly lean = false,
  ) {
    this.board = { plan, hosts: new Hosts(plan) };
  }

  /** The engine cycles the replay can be moved to (the history of windows), or null when there is none. */
  range(): { lo: number; hi: number } | null {
    const [oldest] = this.history;
    const newest = this.history.at(-1);
    return oldest && newest ? { lo: oldest.seg.end - oldest.seg.n + 1, hi: newest.seg.end } : null;
  }

  /** The engine cycle shown now (a window's first cycle until it plays), or -1. */
  shown(): number {
    return this.cur ? cycleAt(this.cur, this.tau) : -1;
  }

  /**
   * Show the machine at engine `cycle`, frozen there: the window that holds it is taken from the history, the writes before the cycle are
   * applied at once and the cycle's own beats and writes play on the next update. Returns false when no window holds the cycle.
   */
  seek(cycle: number): boolean {
    for (const h of this.history.toReversed()) {
      const start = h.seg.end - h.seg.n + 1;
      if (cycle < start || cycle > h.seg.end) {
        continue;
      }
      this.show(prepare(h.seg, ++this.seq, h.stored), cycle - start);
      return true;
    }
    return false;
  }

  /** Put a window on screen at cycle `k` of it, the cycles before `k` already done. */
  private show(w: PlayWindow, k: number): void {
    this.cur = w;
    this.pending = null;
    this.tau = k;
    this.fadeChips = [];
    this.fadeFrom = -1e9;
    for (let j = 0; j < k; j++) {
      w.store?.step(w.end - w.n + 1 + j, w.seq * 1000 + j);
    }
    this.lastShown = k - 1;
  }

  /** A new snapshot's trace. Only the newest waiting window is kept: the replay is a sample of the run, not all of it. */
  push(seg: TraceSnap | undefined, stored?: StoredSnap): void {
    if (!seg || seg.rows.length === 0) {
      return;
    }
    if (this.cur && seg.end === this.cur.end) {
      return;
    }
    if (this.pending && seg.end === this.pending.end) {
      return;
    }
    if (this.cur && seg.end < this.cur.end - 1000) {
      this.cur = null;
      this.pending = null;
      this.history = [];
    } // a new attempt: the cycles started over
    this.history.push({ seg, stored });
    if (this.history.length > HISTORY) {
      this.history.shift();
    }
    this.pending = prepare(seg, ++this.seq, stored);
  }

  /** Forget everything (the machine was reset or the plan changed). */
  reset(): void {
    this.cur = null;
    this.pending = null;
    this.history = [];
    this.fadeChips = [];
    this.tau = 0;
    this.lastShown = -1;
  }

  /**
   * Advance to game time `now` (ms) and return what to draw. While the game is `paused` the replay does not play: a window that arrives
   * (a step of the machine) is shown at once at its last cycle, so each step moves the die to the cycle it ran.
   */
  update(now: number, paused = false): Frame {
    if (paused && this.pending) {
      const w = this.pending;
      this.show(w, w.n - 1);
    }
    const dt = this.lastNow ? Math.max(0, Math.min(0.25, (now - this.lastNow) / 1000)) : 0;
    this.lastNow = now;
    if (!this.cur && this.pending) {
      this.take(this.pending);
    }
    if (this.cur) {
      this.advance(this.cur, now, dt);
    }
    const passed: Passed = this.cur ? this.playBeats(this.cur) : { applied: [], beats: [], tick: false };
    const fadeT = clamp01((now - this.fadeFrom) / (FADE_S * 1000));
    const fading = fadeT < 1 ? this.fadeChips.map((c) => ({ ...c, alpha: c.alpha * (1 - fadeT) })) : [];
    const w = this.cur;
    return {
      store: w?.store ?? null,
      ...passed,
      tau: this.tau,
      chips: w && !this.lean ? chipsAt(this.board, w, Math.min(this.tau, w.n - 1)) : [],
      fading,
      window: w?.seq ?? 0,
      cycle: w ? cycleAt(w, this.tau) : 0,
    };
  }

  /** Start showing window `w` from its first cycle. */
  private take(w: PlayWindow): void {
    this.cur = w;
    this.pending = null;
    this.tau = 0;
    this.lastShown = -1;
  }

  /** Run the clock of window `w` by `dt` seconds. After its last cycle it holds, or gives way to the next window. */
  private advance(w: PlayWindow, now: number, dt: number): void {
    this.tau += dt * this.cyclesPerSec;
    const last = w.n - 1;
    if (this.tau > last + HOLD) {
      if (this.pending && this.pending.end !== w.end) {
        // the next window: the old one fades while the new one starts
        this.fadeChips = this.lean ? [] : chipsAt(this.board, w, last);
        this.fadeFrom = now;
        this.take(this.pending);
      } else {
        this.tau = last + HOLD;
      }
    }
  }

  /** Every cycle boundary passed since the last update: its beats, and its stores applied to the die. */
  private playBeats(w: PlayWindow): Passed {
    const passed: Passed = { applied: [], beats: [], tick: false };
    const t = Math.min(this.tau, w.n - 1);
    // the first frame of a window counts its start
    const k0 = this.lastShown < 0 ? 0 : Math.floor(this.lastShown) + 1;
    for (let k = k0; k <= Math.floor(t); k++) {
      passed.beats.push(...beatsAt(w, k, this.board.hosts.ooo));
      passed.tick = true;
      if (w.store) {
        passed.applied.push(...w.store.step(w.end - w.n + 1 + k, w.seq * 1000 + k));
      }
    }
    this.lastShown = Math.max(this.lastShown, Math.floor(t));
    return passed;
  }

  /** What every instruction is doing at the cycle being shown: its stage code. Oldest first. */
  now(): NowRow[] {
    const w = this.cur;
    return w ? rowsAt(w, Math.min(w.n - 1, Math.floor(this.tau)), this.board.hosts.ooo) : [];
  }

  /** The block an instruction in stage `ch` (lane `lane`) is in, or undefined where the die shows none. */
  hostOf(ch: string, lane: number, instr: Instr): Block | undefined {
    return this.board.hosts.host(ch, lane, instr)?.block;
  }
}
