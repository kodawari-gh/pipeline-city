// The motion of every kind of part (buildmotion.ts), with its length set.
import { BOARD_PART_MOTIONS } from './board-parts';
import { SHELL_PART_MOTIONS } from './shell-parts';
import type { Key, Motion } from './types';

export const MOTIONS: Record<string, Motion> = { ...BOARD_PART_MOTIONS, ...SHELL_PART_MOTIONS };

/**
 * Every action takes about a second, whatever the part (a player does this many times; the point is to see how it comes apart, not to wait): the keys
 * give the shape and the proportions, and this sets the length. The shell and the board are bigger and take a little longer.
 */
const ACTION_SECONDS = 1,
  BIG_SECONDS = 1.5;
const BIG = new Set(['case', 'board']);
/** A key of a motion that takes `total` seconds, shortened for one of `want` seconds. */
const timed = (x: Key, want: number, total: number): Key => ({ ...x, sec: Math.max(0.06, (x.sec * want) / total) });
for (const [kind, m] of Object.entries(MOTIONS)) {
  const total = m.keys.reduce((t, x) => t + x.sec, 0),
    want = BIG.has(kind) ? BIG_SECONDS : ACTION_SECONDS;
  if (total > want) {
    MOTIONS[kind] = { ...m, keys: m.keys.map((x) => timed(x, want, total)) };
  }
}
