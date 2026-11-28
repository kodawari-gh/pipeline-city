// The checks of the game's own fields: the optional ones (video, first boot, sandbox, levels), then the counters.

import { MAX_LEVEL } from '../../features/economy/sim/levels';
import { isAmount, isNat, isObj } from './saveGuards';

type Raw = Readonly<Record<string, unknown>>;

export function checkVideo(video: unknown): void {
  if (video !== undefined && typeof video !== 'string') {
    throw new Error('save: "video" must be a string');
  }
}

const isIdList = (x: unknown): boolean => Array.isArray(x) && x.every((id) => typeof id === 'string');

/** The first boot tick and the sandbox fields. */
export function checkSandbox(s: Raw): void {
  const { firstBootTick, sandbox, sandboxLevel } = s;
  if (firstBootTick !== undefined && firstBootTick !== null && !isNat(firstBootTick)) {
    throw new Error('save: "firstBootTick" must be a non-negative integer or null');
  }
  if (sandbox !== undefined && typeof sandbox !== 'boolean') {
    throw new Error('save: "sandbox" must be a boolean');
  }
  if (sandboxLevel !== undefined && (!isNat(sandboxLevel) || sandboxLevel < 1 || sandboxLevel > MAX_LEVEL)) {
    throw new Error(`save: "sandboxLevel" must be a whole number from 1 to ${MAX_LEVEL}`);
  }
  for (const k of ['sandboxOff', 'sandboxKindsOff'] as const) {
    if (s[k] !== undefined && !isIdList(s[k])) {
      throw new Error(`save: "${k}" must be a list of ids`);
    }
  }
}

const isLevelTicks = (x: unknown): boolean =>
  isObj(x) && Object.entries(x).every(([k, v]) => /^[0-9]+$/u.test(k) && isNat(v));

/** The client base, the level and the counts that go with them. */
export function checkLevels(s: Raw): void {
  if (s['clientBase'] !== undefined && !isAmount(s['clientBase'])) {
    throw new Error('save: "clientBase" must be a finite number >= 0');
  }
  for (const k of ['level', 'declined', 'expired'] as const) {
    if (s[k] !== undefined && !isNat(s[k])) {
      throw new Error(`save: "${k}" must be a non-negative integer`);
    }
  }
  if (s['level'] !== undefined && Number(s['level']) > MAX_LEVEL) {
    throw new Error(`save: "level" must be at most ${MAX_LEVEL}`);
  }
  if (s['levelTicks'] !== undefined && !isLevelTicks(s['levelTicks'])) {
    throw new Error('save: "levelTicks" must map level numbers to ticks');
  }
}

function num(s: Raw, k: string, min = 0): number {
  const x = s[k];
  if (typeof x !== 'number' || !Number.isFinite(x) || x < min) {
    throw new Error(`save: "${k}" must be a number >= ${min}`);
  }
  return x;
}

function int(s: Raw, k: string, min = 0): number {
  const x = num(s, k, min);
  if (!Number.isInteger(x)) {
    throw new TypeError(`save: "${k}" must be an integer`);
  }
  return x;
}

/** The numbers every save has, and the PSU trip flag. */
export function checkCounters(s: Raw): void {
  int(s, 'seed');
  if (int(s, 'prngState') > 0xff_ff_ff_ff) {
    throw new Error('save: "prngState" must be a uint32');
  }
  num(s, 'money');
  int(s, 'baseTick');
  int(s, 'nextKeyId', 1);
  int(s, 'completed');
  int(s, 'errors');
  int(s, 'dropped');
  num(s, 'avgTurnaround', 1e-9);
  int(s, 'nextInvId', 1);
  if (typeof s['tripped'] !== 'boolean') {
    throw new TypeError('save: "tripped" must be a boolean');
  }
}

export function checkLastCompleted(last: unknown): void {
  if (last !== null && !isObj(last)) {
    throw new Error('save: "lastCompleted" must be an object or null');
  }
}
