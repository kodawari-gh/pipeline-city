// The helpers the tables of build mode motions (buildmotion.ts) are written with.
import type { Key, Motion } from './types';

/** A keyframe the part travels to. */
export const k = (at: readonly [number, number, number], sec: number, [remove, fit]: [string, string]): Key => ({
  at,
  sec,
  remove,
  fit,
  turn: 0,
  slide: 0,
});

export const HOME: readonly [number, number, number] = [0, 0, 0];

/** Hold in place (the part does not move: a latch opens, a screw turns). */
export const hold = (sec: number, remove: string, fit: string): Key => ({
  ...k(HOME, sec, [remove, fit]),
  hold: true,
});

/** How far the loop's pump head turns (rad) to break it free of the paste, about its own axis. */
export const PUMP_TWIST = 0.2;

/** Pull straight out of the socket, then carry away. */
export function lift({
  rise,
  away,
  sec,
  verbs,
}: {
  rise: number;
  away: readonly [number, number, number];
  sec: [number, number];
  verbs: [string, string, string, string];
}): Key[] {
  return [k([0, 0, rise], sec[0], [verbs[0], verbs[3]]), k(away, sec[1], [verbs[1], verbs[2]])];
}

/** A case fan: its screws, off its wall by `off`, then out through the open side. */
export const fanMotion = (off: readonly [number, number, number]): Motion => ({
  keys: [
    hold(0.4, 'Undo the four fan screws', 'Tighten the four fan screws'),
    k(off, 0.5, ['Pull the fan off its mount', 'Press the fan onto its mount']),
    k([off[0], off[1], off[2] + 3000], 0.8, ['Lift the fan away', 'Bring the fan over its mount']),
  ],
});
