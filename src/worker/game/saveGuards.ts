// The shape guards that the save's migration and checks share.

import * as boardSim from '../../features/board/sim';

export const isObj = (x: unknown): x is Record<string, unknown> =>
  typeof x === 'object' && x !== null && !Array.isArray(x);

export const isNat = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 0;

export const isUint32 = (x: unknown): x is number => isNat(x) && x <= 0xff_ff_ff_ff;

/** A finite number >= 0. */
export const isAmount = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && x >= 0;

export const isPairList = (x: unknown): x is [number, number][] =>
  Array.isArray(x) && x.every((p) => Array.isArray(p) && p.length === 2 && isNat(p[0]) && isNat(p[1]));

/** Whether the id names a storage device installed on the board. */
export function isStorageId(devices: readonly { id: string; spec: string }[], id: unknown): boolean {
  const dev = devices.find((x) => x.id === id);
  return dev !== undefined && boardSim.getSpec(dev.spec)?.kind === 'storage';
}
