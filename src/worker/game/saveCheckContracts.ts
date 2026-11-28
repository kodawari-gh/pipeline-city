// The checks of the saved cloud-storage contracts: the open offers and the running ones.

import * as contractBook from '../../features/economy/sim/contracts';
import { isAmount, isNat, isObj, isUint32 } from './saveGuards';

const TERM_NUMBERS = [
  'seed',
  'blocks',
  'duration',
  'readEvery',
  'readDeadline',
  'readTicks',
  'minDriveTier',
  'maxMisses',
];

/** The terms that an offer and a running contract share. */
function checkTerms(c: Record<string, unknown>, where: string): void {
  if (!contractBook.CONTRACT_KINDS.some((k) => k.id === c['kind'])) {
    throw new Error(`save: ${where}.kind is not a contract kind`);
  }
  if (typeof c['client'] !== 'string') {
    throw new TypeError(`save: ${where}.client must be a string`);
  }
  for (const k of TERM_NUMBERS) {
    if (!isNat(c[k])) {
      throw new Error(`save: ${where}.${k} must be a non-negative integer`);
    }
  }
  if (['blocks', 'duration', 'readEvery'].some((k) => Number(c[k]) < 1)) {
    throw new Error(`save: ${where} has empty terms`);
  }
  if (!isAmount(c['levelPay']) || c['levelPay'] === 0) {
    throw new Error(`save: ${where}.levelPay must be a positive number`);
  }
}

/** What a running contract is: which file on which drive, and for how long. */
function hasContractFields(a: Record<string, unknown>): boolean {
  return (
    isNat(a['id']) &&
    typeof a['deviceId'] === 'string' &&
    typeof a['drive'] === 'string' &&
    isNat(a['fileId']) &&
    isNat(a['startedAt']) &&
    isNat(a['endsAt']) &&
    typeof a['mirrored'] === 'boolean'
  );
}

/** The money, the random stream and the reads of a running contract. */
function hasContractTotals(a: Record<string, unknown>): boolean {
  const { rate, owed, rng, pending } = a;
  return (
    isAmount(rate) &&
    typeof owed === 'number' &&
    Number.isFinite(owed) &&
    isUint32(rng) &&
    ['nextRead', 'served', 'missed', 'earned', 'fees'].every((k) => isNat(a[k])) &&
    Array.isArray(pending) &&
    pending.every((p) => isObj(p) && isNat(p['due']) && isNat(p['left']))
  );
}

function checkOffer(o: unknown, where: string): void {
  if (!isObj(o) || !['id', 'offeredAt', 'expiresAt'].every((k) => isNat(o[k]))) {
    throw new Error(`save: ${where} must be an offer`);
  }
  checkTerms(o, where);
}

function checkRunning(a: unknown, where: string): void {
  if (!isObj(a) || !hasContractFields(a) || !hasContractTotals(a)) {
    throw new Error(`save: ${where} must be a running contract`);
  }
  checkTerms(a, where);
}

function isContractsBlock(c: unknown): c is { offers: unknown[]; active: unknown[] } {
  return (
    isObj(c) &&
    isNat(c['nextId']) &&
    c['nextId'] >= 1 &&
    isUint32(c['rng']) &&
    Array.isArray(c['offers']) &&
    Array.isArray(c['active'])
  );
}

export function checkContracts(c: unknown): void {
  if (c === undefined) {
    return;
  }
  if (!isContractsBlock(c)) {
    throw new Error('save: "contracts" must be {nextId, rng, offers, active}');
  }
  for (const [i, o] of c.offers.entries()) {
    checkOffer(o, `contracts.offers[${i}]`);
  }
  for (const [i, a] of c.active.entries()) {
    checkRunning(a, `contracts.active[${i}]`);
  }
}
