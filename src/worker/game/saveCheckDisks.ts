// The checks of the saved drives: the ledger of files, the written blocks and the media state.

import type * as boardSim from '../../features/board/sim';
import * as fileSystem from '../../features/storage/sim/fs';
import { isNat, isObj, isPairList, isStorageId, isUint32 } from './saveGuards';

const MOUNTS: ReadonlySet<string> = new Set(['clean', 'dirty', 'damaged', 'unformatted']);

function checkMedia(m: unknown, where: string): void {
  if (
    !isObj(m) ||
    !isPairList(m['wear']) ||
    !Array.isArray(m['bad']) ||
    !m['bad'].every(isNat) ||
    !isUint32(m['rng'])
  ) {
    throw new Error(`save: ${where} must be {wear, bad, rng}`);
  }
}

/** The fields every file record has. */
function isFileRecord(f: unknown): f is Record<string, unknown> {
  return (
    isObj(f) &&
    isNat(f['id']) &&
    f['id'] >= 1 &&
    typeof f['owner'] === 'string' &&
    fileSystem.FILE_KINDS.some((k) => k === f['kind']) &&
    isPairList(f['extents']) &&
    f['extents'].length > 0
  );
}

function checkFile(f: unknown, where: string): void {
  if (!isFileRecord(f)) {
    throw new Error(`save: ${where} must be {id, owner, kind, extents}`);
  }
  for (const k of ['soft', 'lost'] as const) {
    if (f[k] !== undefined && f[k] !== true) {
      throw new Error(`save: ${where}.${k} must be true when present`);
    }
  }
  if (f['seed'] !== undefined && !isNat(f['seed'])) {
    throw new Error(`save: ${where}.seed must be a non-negative integer`);
  }
}

function checkDisk(d: unknown, where: string, devices: readonly { id: string; spec: string }[]): void {
  if (!isObj(d)) {
    throw new Error(`save: ${where} must be an object`);
  }
  if (!isStorageId(devices, d['deviceId'])) {
    throw new Error(`save: ${where}.deviceId must name an installed storage device`);
  }
  if (typeof d['mount'] !== 'string' || !MOUNTS.has(d['mount'])) {
    throw new Error(`save: ${where}.mount is not a mount state`);
  }
  if (!Array.isArray(d['files'])) {
    throw new TypeError(`save: ${where}.files must be a list`);
  }
  for (const [i, f] of d['files'].entries()) {
    checkFile(f, `${where}.files[${i}]`);
  }
  if (d['written'] !== undefined && !isPairList(d['written'])) {
    throw new Error(`save: ${where}.written must be a list of [first, len]`);
  }
  checkMedia(d['media'], `${where}.media`);
  if (d['twin'] !== undefined) {
    checkMedia(d['twin'], `${where}.twin`);
  }
}

export function checkDisks(disks: unknown, board: boardSim.BoardJson): void {
  if (disks === undefined) {
    return;
  }
  if (!Array.isArray(disks)) {
    throw new TypeError('save: "disks" must be a list');
  }
  for (const [i, d] of disks.entries()) {
    checkDisk(d, `disks[${i}]`, board.devices);
  }
}
