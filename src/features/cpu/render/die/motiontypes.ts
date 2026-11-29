// The shapes of the die's replay (see diemotion.ts): the ways along the wires, the window it plays, what it draws and what happens at its
// cycle boundaries.

import type { Block, Link, Pt } from '../core/cpuplan';
import type { StoreEvent, StoreReplay } from './motionstore';

export type OpClass = 'alu' | 'mul' | 'ld' | 'st' | 'br' | 'sys';

/** A link, and whether it is walked backwards. */
export interface Walk {
  link: Link;
  reverse: boolean;
}

export interface Route {
  pts: Pt[];
  len: number;
  links: Walk[];
}

/** Two block ids: where a way starts and where it ends. */
export interface Span {
  from: string;
  to: string;
}

/** What places an instruction on the die besides its stage and lane. */
export interface Instr {
  op: string;
  id: number;
}

/** A block an instruction is in, and whether its chip shows there. */
export interface Placed {
  block: Block;
  visible: boolean;
}

export interface PreparedRow {
  id: number;
  pc: number;
  word: number;
  op: string;
  text: string;
  codes: string;
  lanes: number[];
}

/** One window of the trace, ready to play. */
export interface PlayWindow {
  seq: number;
  end: number;
  n: number;
  rows: PreparedRow[];
  store: StoreReplay | null;
}

/** What an instruction is doing at the cycle shown. */
export interface NowRow {
  id: number;
  op: string;
  ch: string;
  text: string;
  pc: number;
  word: number;
  lane: number;
  fresh: boolean;
  stalled: boolean;
}

export interface ChipState {
  /** `<window>:<instruction id>`, stable while the chip lives. */
  key: string;
  id: number;
  op: string;
  text: string;
  x: number;
  y: number;
  scale: number;
  alpha: number;
  /** The instruction waits here (the same stage two cycles running, in order engines). */
  stalled: boolean;
  /** Flushed: wrong-path work being thrown away. */
  flushed: boolean;
  /** The block it is in (or leaving). */
  host: string;
  /** Its address and raw word. */
  pc: number;
  word: number;
  /** The stage it is in (F D X M W S R C, x flushed), the stage it goes to next and how far along that step it is (0..1): the token changes with them. */
  stage: string;
  next: string;
  e: number;
  /** On a step between two blocks: the block it left and the block it goes to (otherwise both are `host`). */
  from?: string;
  to?: string;
  /** Where the instruction is on the wires between the two blocks (only the die's own traces, never across a block); undefined when no trace joins them. */
  wx?: number | undefined;
  wy?: number | undefined;
}

/** Something that happens at a cycle boundary: the die turns it into packets on the wires. */
export interface BeatEvent {
  /** The stage code the instruction enters (F D X M W S R C) or `x` for a flush. */
  to: string;
  lane: number;
  op: string;
  id: number;
  /** The engine cycle of the beat, the instruction's disassembly and pc. */
  cycle: number;
  text: string;
  pc: number;
  /** Cycles the instruction stays in this stage (counted from this beat to the end of the window at most). */
  dwell: number;
  /** An in-order instruction that stays in M for more than one cycle: a data cache miss. */
  miss: boolean;
}

export interface Frame {
  /** What is stored at the cycle shown (null without a stored state). */
  store: StoreReplay | null;
  /** The writes of the cycles this update crossed (they have just happened). */
  applied: StoreEvent[];
  /** Cycles into the current window (fractional). */
  tau: number;
  chips: ChipState[];
  /** The previous window, fading. */
  fading: ChipState[];
  /** Beats crossed by this update. */
  beats: BeatEvent[];
  /** A cycle boundary was crossed (the clock ticks). */
  tick: boolean;
  /** Which window of the trace is playing (changes when the next one starts). */
  window: number;
  /** The engine cycle shown. */
  cycle: number;
}

export interface PacketPlan {
  link: Link;
  reverse: boolean;
  delay: number;
  color: 'inst' | 'bad' | 'mute';
}

/** The writes the die has just seen, of the beat's cycle, by kind. */
export interface BeatContext {
  events: StoreEvent[];
}
