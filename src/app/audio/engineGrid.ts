// The music grid of the audio engine (engine.ts): the grid time of a call, the per-beat cue cap, and the look-ahead queue.
// The grid runs from `grid.t0`, the first music start: a bar is 4 beats, a loop 4 bars (music.ts). A quantised call waits for its
// grid point.
import * as musicTrack from './music';
import { live } from './engineGraph';

type Graph = NonNullable<typeof live.graph>;

/** The grid's start (ctx seconds): null until the first music voice starts. */
interface Grid {
  t0: number | null;
}
export const grid: Grid = { t0: null };
/** The event starts counted in the current beat (`perBeat`): the beat index and how many started in it. */
let beatTally = { beat: -1, n: 0 };

/**
 * True when a cue at ctx time `at` may start: fewer than `perBeat` event cues start in its beat of the grid. It counts the start.
 * No grid yet (no music started): always true.
 */
export function beatAllows(at: number, perBeat: number): boolean {
  if (grid.t0 === null) {
    return true;
  }
  const beat = Math.floor((at - grid.t0) / musicTrack.BEAT_S + 1e-6);
  if (beat !== beatTally.beat) {
    beatTally = { beat, n: 0 };
  }
  if (beatTally.n >= perBeat) {
    return false;
  }
  beatTally.n++;
  return true;
}

/** The time a call takes effect: now, or the next beat or bar line on the grid. */
export function quantTime(g: Graph, q: musicTrack.Quant, beats = 0): number {
  const now = g.ctx.currentTime;
  if (q === 'now' || grid.t0 === null) {
    return now;
  }
  return (
    musicTrack.nextOnGrid(now + 0.05, grid.t0, q === 'bar' ? musicTrack.BAR_S : musicTrack.BEAT_S) +
    beats * musicTrack.BEAT_S
  );
}

// Look-ahead (ticket #61): a music call is queued with its grid time. A timer (every TICK_MS) runs each queued call once its time
// is within LOOK_AHEAD_S of the audio clock, in time order. Calls on one voice keep their issue order (see `queueMusic`).
interface Due {
  at: number;
  id: string;
  run: () => void;
}
const LOOK_AHEAD_S = 0.1;
const TICK_MS = 25;
const due: Due[] = [];
/** The last grid time queued per voice id. A later call on that id is never earlier, so a start, gain and stop stay in order. */
const lastAt = new Map<string, number>();
let tickTimer: ReturnType<typeof setInterval> | null = null;

/** Run every queued call due within the look-ahead window. The timer stops when the queue is empty. */
function runDue(g: Graph): void {
  const horizon = g.ctx.currentTime + LOOK_AHEAD_S;
  while ((due[0]?.at ?? Infinity) <= horizon) {
    due.shift()?.run();
  }
  if (due.length === 0 && tickTimer !== null) {
    clearInterval(tickTimer);
    tickTimer = null;
  }
}

/**
 * The tab hides: the calls not yet run are dropped (they would start or fade voices on a hidden tab). `lastAt` goes too, so the
 * return is not held back by a dropped call's grid time. True when any call was dropped.
 */
export function dropMusicQueue(): boolean {
  const any = due.length > 0;
  due.length = 0;
  lastAt.clear();
  if (tickTimer !== null) {
    clearInterval(tickTimer);
    tickTimer = null;
  }
  return any;
}

/** Queue a music call for grid time `at` (ordered after the voice's earlier calls, and by time), then run what is already due. */
export function queueMusic(g: Graph, { id, at, run }: Due): void {
  const t = Math.max(at, lastAt.get(id) ?? -Infinity);
  lastAt.set(id, t);
  let i = due.length;
  while (i > 0 && (due[i - 1]?.at ?? -Infinity) > t) {
    i--;
  }
  due.splice(i, 0, { at: t, id, run });
  tickTimer ??= setInterval(() => {
    if (live.graph) {
      runDue(live.graph);
    }
  }, TICK_MS);
  runDue(g);
}
