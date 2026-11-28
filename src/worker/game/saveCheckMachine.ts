// The checks of the saved machine: the board, the owned parts, the cables and milestones, the OS and the power bill.

import * as boardSim from '../../features/board/sim';
import { offerPrice } from '../../features/economy/sim/economy';
import { getOsSpec } from '../../features/os/sim';
import { isAmount, isNat, isObj, isStorageId } from './saveGuards';
import { PROGRESS_KEYS } from './saveProgress';

/** Check the board and give it back, typed. */
export function checkBoard(board: unknown): boardSim.BoardJson {
  if (!isObj(board)) {
    throw new Error('save: "board" missing');
  }
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- `boardFromJson` validates every field and throws
  const json = board as unknown as boardSim.BoardJson;
  try {
    boardSim.boardFromJson(json);
  } catch (error) {
    throw new Error(`save: invalid board (${error instanceof Error ? error.message : String(error)})`, {
      cause: error,
    });
  }
  return json;
}

const isOwnedItem = (p: unknown): boolean =>
  isObj(p) && typeof p['id'] === 'string' && typeof p['spec'] === 'string' && offerPrice(p['spec']) !== undefined;

export function checkInventory(inventory: unknown): void {
  if (!Array.isArray(inventory) || !inventory.every((p) => isOwnedItem(p))) {
    throw new Error('save: "inventory" must be a list of {id, spec} with known item ids');
  }
}

// the wall cords and their milestone came later: a save without them is read as plugged in (additive, no version bump)
// and the fan cables later still: a save without them is read as plugged in (`Game.restore`)
const isOptionalFlag = (k: string): boolean =>
  k === 'pcmains' || k === 'monmains' || k === 'mainsConnected' || boardSim.isFanCable(k);

/** An object that says true or false for every one of the keys (the ones that came later may be absent). */
function hasFlags(o: unknown, keys: readonly string[]): boolean {
  if (!isObj(o)) {
    return false;
  }
  return keys.every((k) => typeof o[k] === 'boolean' || (isOptionalFlag(k) && o[k] === undefined));
}

export function checkCables(cables: unknown): void {
  if (!hasFlags(cables, boardSim.CABLE_IDS)) {
    throw new Error('save: "cables" must say whether each cable is connected');
  }
}

export function checkProgress(progress: unknown): void {
  if (!hasFlags(progress, PROGRESS_KEYS)) {
    throw new Error('save: "progress" must be a list of boolean milestones');
  }
}

export function checkOs(os: unknown, board: boardSim.BoardJson): void {
  if (os === null) {
    return;
  }
  if (!isObj(os) || typeof os['spec'] !== 'string' || typeof os['deviceId'] !== 'string') {
    throw new Error('save: "os" must be {spec, deviceId} or null');
  }
  const spec = getOsSpec(os['spec']);
  if (!spec || spec.later === true) {
    throw new Error(`save: unknown OS "${os['spec']}"`);
  }
  if (!isStorageId(board.devices, os['deviceId'])) {
    throw new Error('save: "os" must name an installed storage device');
  }
}

const isTickOrNull = (x: unknown): boolean => x === null || isNat(x);

const isLastBill = (x: unknown): boolean =>
  x === null || (isObj(x) && isNat(x['tick']) && isAmount(x['wh']) && isNat(x['amount']));

/** The meter and the bill's state; money owed has the tick it is owed since. */
function isBill(b: unknown): boolean {
  return (
    isObj(b) &&
    isAmount(b['wh']) &&
    isAmount(b['billedWh']) &&
    isTickOrNull(b['nextTick']) &&
    isNat(b['unpaid']) &&
    isTickOrNull(b['unpaidSince']) &&
    typeof b['powerCut'] === 'boolean' &&
    isNat(b['paid']) &&
    !(b['unpaid'] > 0 && b['unpaidSince'] === null) &&
    isLastBill(b['last'])
  );
}

export function checkBill(bill: unknown): void {
  if (bill !== undefined && !isBill(bill)) {
    throw new Error('save: "bill" must be the meter and the bill\'s state');
  }
}
