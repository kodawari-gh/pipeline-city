// What the live layer of the secure module's symbols reads and writes (`tpmlive.ts`, `tpmliveengines.ts`): the module's state as the symbols need it,
// the rectangles to light and the texts to put in them.
import type { Rect } from '../../cpu/render/core/cpuplan';
import type { TpmOpt } from './tpmgeom';

/** What the module is doing, as the symbols need it: the snapshot, or a replay of a command that finished before the player looked. */
export interface TpmShow {
  phase: 'idle' | 'in' | 'work' | 'out';
  /** How far through the phase (0..1). */
  progress: number;
  cmd: number;
  arg0: number;
  arg1: number;
  result: number;
  fault: number;
  busy: boolean;
  error: boolean;
  done: boolean;
  /** Words hashed so far and the hash so far (a measure in its work phase). */
  hashed: number;
  partial: number;
  range: { lo: number; hi: number } | null;
  ram: number;
  sealed: { handle: number; value: number }[];
  guardedAccesses: number;
  measuredWords: number;
  lastViolation: number;
  surcharge: number;
  /** A command replayed after it finished (the registers are its, the running hash is not known), not the module's state now. */
  replay: boolean;
  /** The clock the motion runs on (ms). */
  ms: number;
}

type LiveKey = 'alu' | 'mul' | 'ld' | 'st' | 'br' | 'bad';
interface TpmLiveItem {
  rect: Rect;
  color: LiveKey;
  a: number;
}
interface TpmLiveText {
  rect: Rect;
  top: string;
  ink?: boolean;
  small?: boolean;
  fit?: number;
}
export interface TpmLive {
  texts: TpmLiveText[];
  lit: TpmLiveItem[];
}

/** One block being read: its symbol's area, the module's state, the plan input's measures and what to add to. */
export interface TpmLiveDraw {
  a: Rect;
  s: TpmShow;
  opt: TpmOpt;
  out: TpmLive;
}

/** The engine block a command works in. */
export const ENGINE_OF: Record<number, string> = {
  1: 'hash',
  2: 'quote',
  3: 'vault',
  4: 'vault',
  5: 'guard',
  6: 'guard',
};

/** A pulse in 0..1 that runs along items `k`. */
export const wave = (ms: number, k: number, speed = 1): number => 0.5 + 0.5 * Math.sin(ms / (90 / speed) - k * 0.9);

export const hex = (n: number, d = 8): string => (n >>> 0).toString(16).padStart(d, '0');

/** A line of text in `rect`, made to fit `fit` characters. */
export const note = (rect: Rect, top: string, fit: number): TpmLiveText => ({
  rect,
  top,
  small: true,
  ink: true,
  fit,
});

/** The eight hex digits of `n`, one in each cell; `ink` false greys them. */
export function writeHex(out: TpmLive, cells: Rect[], { n, ink }: { n: number; ink: boolean }): void {
  const h = hex(n);
  for (const [j, rect] of cells.entries()) {
    out.texts.push({ rect, top: h.charAt(j), small: true, ink });
  }
}
