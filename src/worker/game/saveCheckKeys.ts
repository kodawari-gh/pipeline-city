// The checks of the saved keys: one key, the tray, the plugged key and the network block with its offers and spool.

import { jobClass } from '../../features/economy/sim/levels';
import { TEMPLATES } from '../../features/jobs/sim/gen';
import { isNat, isObj } from './saveGuards';

function checkKey(r: unknown, where: string): asserts r is Record<string, unknown> {
  if (!isObj(r)) {
    throw new Error(`save: ${where} must be an object`);
  }
  if (typeof r['template'] !== 'string' || !(r['template'] in TEMPLATES)) {
    throw new Error(`save: ${where} has unknown template "${String(r['template'])}"`);
  }
  for (const k of ['id', 'seed', 'scale', 'arrival', 'deadline']) {
    if (!isNat(r[k])) {
      throw new Error(`save: ${where}.${k} must be a non-negative integer`);
    }
  }
  const scale = Number(r['scale']);
  if (scale < 1 || scale > 16) {
    throw new Error(`save: ${where}.scale out of range`);
  }
  if (r['cls'] !== undefined && (typeof r['cls'] !== 'string' || !jobClass(r['cls']))) {
    throw new Error(`save: ${where}.cls is not a known job class`);
  }
}

export function checkTray(tray: unknown): void {
  if (!Array.isArray(tray)) {
    throw new TypeError('save: "tray" must be an array');
  }
  for (const [i, r] of tray.entries()) {
    checkKey(r, `tray[${i}]`);
  }
}

export function checkPlugged(plugged: unknown): void {
  if (plugged === null) {
    return;
  }
  checkKey(plugged, 'plugged');
  if (
    !['attempts', 'pluggedAt', 'doneAt'].every((k) => isNat(plugged[k])) ||
    typeof plugged['done'] !== 'boolean' ||
    typeof plugged['result'] !== 'string'
  ) {
    throw new Error('save: "plugged" needs attempts, pluggedAt, doneAt, done and result');
  }
  if (plugged['ranAt'] !== undefined && !isNat(plugged['ranAt'])) {
    throw new Error('save: "plugged" ranAt must be a tick');
  }
}

/** A network block with the right fields (its keys are checked after). */
function isNetBlock(n: unknown): n is { offers: unknown[]; spool: unknown[] } {
  return (
    isObj(n) &&
    isNat(n['ispTier']) &&
    isNat(n['routerTier']) &&
    isNat(n['deadTicks']) &&
    typeof n['networkLinked'] === 'boolean' &&
    (n['lan'] === null || typeof n['lan'] === 'string') &&
    Array.isArray(n['offers']) &&
    Array.isArray(n['spool'])
  );
}

export function checkNet(net: unknown): void {
  if (net === undefined) {
    return;
  }
  if (!isNetBlock(net)) {
    throw new Error('save: "net" is not a valid network block');
  }
  for (const list of ['offers', 'spool'] as const) {
    for (const [i, r] of net[list].entries()) {
      checkKey(r, `net.${list}[${i}]`);
    }
  }
}
