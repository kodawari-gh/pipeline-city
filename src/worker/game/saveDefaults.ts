// The fields that came into the save without a version bump: a save without one gets its default here, before the checks.

import * as boardSim from '../../features/board/sim';
import { isObj } from './saveGuards';
import { NEW_FLAGS, PROGRESS_KEYS } from './saveProgress';

type Raw = Record<string, unknown>;

/** Saves from before the cooler became an install step have no `coolerInstalled`: it was pre-mounted, so derive it. */
function fillCooler(s: Raw): void {
  const { progress, board } = s;
  if (!isObj(progress) || typeof progress['coolerInstalled'] === 'boolean' || !isObj(board)) {
    return;
  }
  const { devices } = board;
  if (Array.isArray(devices)) {
    s['progress'] = {
      ...progress,
      coolerInstalled: devices.some(
        (d: { spec?: unknown }) => typeof d.spec === 'string' && boardSim.getSpec(d.spec)?.kind === 'cooler',
      ),
    };
  }
}

/** Saves from before the manual boot loop have no `firstManualCycle`: whoever handed back a key had cycled the machine. */
function fillManualCycle(s: Raw): void {
  const { progress } = s;
  if (isObj(progress) && typeof progress['firstManualCycle'] !== 'boolean') {
    s['progress'] = { ...progress, firstManualCycle: progress['firstKeyEjected'] === true };
  }
}

/** Saves from before the network have the ethernet cable unplugged. */
function fillLan(s: Raw): void {
  const { cables } = s;
  if (isObj(cables) && typeof cables['lan'] !== 'boolean') {
    s['cables'] = { ...cables, lan: false };
  }
}

/**
 * Saves from before the accelerators have no PCIe power lead: it is unplugged (like the ethernet cable). The leads came later
 * (pcie first, pcie2..4 with the lead model): a save without them has them unplugged.
 */
function fillPcieLeads(s: Raw): void {
  const { cables } = s;
  if (!isObj(cables)) {
    return;
  }
  const missing = boardSim.PCIE_LEADS.filter((id) => cables[id] === undefined);
  if (missing.length > 0) {
    s['cables'] = { ...cables, ...Object.fromEntries(missing.map((id) => [id, false])) };
  }
}

/** The milestones that came after the tutorial are not reached in a save without them (the network ones among them). */
function fillNewFlags(s: Raw): void {
  const { progress } = s;
  if (!isObj(progress)) {
    return;
  }
  const p: Raw = { ...progress };
  for (const k of PROGRESS_KEYS) {
    if (typeof p[k] !== 'boolean' && NEW_FLAGS.has(k)) {
      p[k] = false;
    }
  }
  s['progress'] = p;
}

/** Fill, in place, what an older save of the current version lacks. A block of the wrong shape is left for the checks. */
export function fillSaveDefaults(s: Raw): void {
  fillCooler(s);
  fillManualCycle(s);
  fillLan(s);
  fillPcieLeads(s);
  fillNewFlags(s);
}
