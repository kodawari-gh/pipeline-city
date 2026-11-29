// Validation of a migrated save (untrusted input): one check per block. The order decides which error a bad save reports.

import { checkContracts } from './saveCheckContracts';
import { checkDisks } from './saveCheckDisks';
import { checkCounters, checkLastCompleted, checkLevels, checkSandbox, checkVideo } from './saveCheckGame';
import { checkNet, checkPlugged, checkTray } from './saveCheckKeys';
import { checkBill, checkBoard, checkCables, checkInventory, checkOs, checkProgress } from './saveCheckMachine';
import type { SaveV5 } from './saveTypes';

/** Throws an Error with a clear message at the first bad field. */
export function checkSave(
  s: Readonly<Record<string, unknown>>,
): asserts s is Readonly<Record<string, unknown>> & SaveV5 {
  checkVideo(s['video']);
  checkNet(s['net']);
  checkSandbox(s);
  checkLevels(s);
  checkCounters(s);
  const board = checkBoard(s['board']);
  checkInventory(s['inventory']);
  checkCables(s['cables']);
  checkProgress(s['progress']);
  checkTray(s['tray']);
  checkPlugged(s['plugged']);
  checkOs(s['os'], board);
  checkBill(s['bill']);
  checkDisks(s['disks'], board);
  checkContracts(s['contracts']);
  checkLastCompleted(s['lastCompleted']);
}
