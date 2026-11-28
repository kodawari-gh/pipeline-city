// The GPU's frame on the dashboard (the graphics display with its cable on a card), as a pure function of the card's snapshot.
// `screenmodel.ts` exports it with the rest of the screen's model.
import type { GpuSnap } from '@/worker/game/types';

/** Width of the picture in cells: the picture kernels' row (`PICTURE_COLS`); the other kernels' arrays read as bars of the same width. */
export const FRAME_COLS = 64;
/** How many base ticks the frame stays up after the card's last launch before the normal screen comes back. */
export const FRAME_HOLD = 8;

export interface FrameModel {
  cols: number;
  rows: number;
  /** One value per cell, the word over 255 (row by row). */
  cells: number[];
  /** The strip under the picture. */
  status: string;
  /** Launches so far: the frame number. */
  seq: number;
}

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

/** A card's output words as cells: whole rows of `FRAME_COLS` (the 64 x 40 picture), each word as a brightness 0..255 scaled to 0..1 (fixed, so a brightness job visibly dims and brightens). The almanac's job preview uses it too. */
export function pictureOf(words: readonly number[]): { cols: number; rows: number; cells: number[] } {
  const rows = Math.max(1, Math.ceil(words.length / FRAME_COLS));
  // oxlint-disable-next-line unicorn/prefer-math-trunc -- `| 0` wraps a word to a signed 32 bit value, `Math.trunc` does not
  const cells = Array.from({ length: rows * FRAME_COLS }, (_, i) => clamp01(((words[i] ?? 0) | 0) / 255));
  return { cols: FRAME_COLS, rows, cells };
}

function frameState(g: GpuSnap): string {
  if (g.error) {
    return 'FAULT';
  }
  return g.phase === 'idle' ? 'DONE' : 'DRAWING';
}

/** The card's output region as a picture (see `pictureOf`). Null before the card's first launch. */
export function frameModel(g: GpuSnap | undefined): FrameModel | null {
  if (!g || g.frame.length === 0) {
    return null;
  }
  const slots = g.stats.instructions * g.lanes;
  const busy = slots > 0 ? Math.round((100 * (slots - g.stats.idleLaneSlots)) / slots) : 0;
  return {
    ...pictureOf(g.frame),
    seq: g.launches,
    status: `FRAME ${g.launches}  ${frameState(g)}  ${g.stats.cycles} CYC  ${g.lanes} LANES ${busy}% BUSY  ${g.stats.conflictCycles} CONFLICTS`,
  };
}

/** What the screen remembers of a card to decide how long its frame stays up: the launch count it last saw and the tick it last saw the card busy or launched. */
export interface FrameHold {
  seq: number;
  at: number;
}

/** Advance the hold with this snapshot's card: the frame is up while the card works and `FRAME_HOLD` ticks after its latest launch. */
export function holdFrame(h: FrameHold, g: GpuSnap | undefined, tick: number): { hold: FrameHold; show: boolean } {
  if (!g || g.launches === 0) {
    return { hold: { seq: g?.launches ?? 0, at: -Infinity }, show: false };
  }
  const hold = g.launches !== h.seq || g.phase !== 'idle' ? { seq: g.launches, at: tick } : h;
  return { hold, show: tick - hold.at <= FRAME_HOLD };
}

const RAMP = [
  [6, 4, 24],
  [38, 12, 110],
  [120, 20, 160],
  [220, 40, 120],
  [255, 130, 40],
  [255, 225, 90],
  [255, 255, 235],
] as const;
/** The picture's colour for a cell value 0..1: deep indigo up through violet and magenta to orange, yellow and white-hot (a heat-map, so low and high read apart). */
export function frameColor(t: number): string {
  const x = clamp01(t) * (RAMP.length - 1),
    i = Math.min(RAMP.length - 2, Math.floor(x)),
    f = x - i;
  const low = RAMP[i] ?? RAMP[0],
    high = RAMP[i + 1] ?? low;
  const c = low.map((a, k) => Math.round(a + ((high[k] ?? a) - a) * f));
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}
