// Save format: versioned plain JSON, config only (no pipeline, registers or RAM). See docs/SAVE.md.
// No DOM imports; used by the worker and by the main thread (to validate imports). The shapes are in saveTypes.ts, the
// milestones in saveProgress.ts, the defaults of older saves in saveDefaults.ts and the validation in saveChecks.ts.

import * as boardSim from '../../features/board/sim';
import { checkSave } from './saveChecks';
import { fillSaveDefaults } from './saveDefaults';
import { isObj } from './saveGuards';
import { newProgress } from './saveProgress';
import type { SavedKey, SaveV1, SaveV2, SaveV3, SaveV4, SaveV5 } from './saveTypes';

export { PROGRESS_KEYS, newProgress, type Progress } from './saveProgress';
export type { Save, SavedDisk, SavedKey, SavedNet, SavedPlugged, SaveV5 } from './saveTypes';

export const SAVE_VERSION = 5;

/** Chain of upgrades: MIGRATIONS[n] turns a version-n save into version n+1. */
const MIGRATIONS: Record<number, (s: any) => any> = {
  /**
   * v1 -> v2: the machine becomes fully assembled and powered off with every cable connected; the queue (and the
   * in-flight request, first) becomes keys in the tray; purchases that were waiting for the board become
   * inventory (the money was already spent). Money, reputation, PRNG and counters are kept.
   */
  1: (s: SaveV1): SaveV2 => {
    if (!isObj(s.board) || !Array.isArray(s.queue) || !Array.isArray(s.pending)) {
      throw new Error('save: not a valid version 1 save');
    }
    const strip = (k: SavedKey): SavedKey => ({
      id: k.id,
      template: k.template,
      seed: k.seed,
      scale: k.scale,
      arrival: k.arrival,
      deadline: k.deadline,
    });
    const keys = [...(s.current ? [strip(s.current)] : []), ...s.queue.map(strip)].sort((a, b) => a.id - b.id);
    return {
      version: 2,
      seed: s.seed,
      prngState: s.prngState,
      money: s.money,
      baseTick: s.baseTick,
      nextKeyId: s.nextReqId,
      completed: s.completed,
      errors: s.errors,
      dropped: s.dropped,
      avgTurnaround: s.avgTurnaround,
      lastCompleted: s.lastCompleted,
      board: s.board,
      inventory: s.pending.map((spec, i) => ({ id: `inv${i + 1}`, spec })),
      nextInvId: s.pending.length + 1,
      cables: {
        atx: true,
        cpu: true,
        video: true,
        lan: false,
        pcmains: true,
        monmains: true,
        pcie: false,
        pcie2: false,
        pcie3: false,
        pcie4: false,
      },
      tray: keys,
      plugged: null,
      tripped: s.tripped,
      progress: newProgress(true),
    };
  },
  /**
   * v3 -> v4: the board tier ladder was renumbered. Old tier 0 (2 DIMMs) becomes Basic (1), old tier 1 becomes Mainstream (2);
   * inventory board ids shift the same way. Every old slot id exists on the new tier, so installed parts stay valid.
   */
  3: (s: SaveV3): SaveV4 => {
    if (!isObj(s.board) || !Array.isArray(s.inventory)) {
      throw new Error('save: not a valid version 3 save');
    }
    const tier = (t: number): number => (t === 0 || t === 1 ? t + 1 : t);
    return {
      ...s,
      version: 4,
      board: { ...s.board, tier: tier(s.board.tier) },
      inventory: s.inventory.map((i) => {
        const m = /^board(?<tier>[0-9]+)$/u.exec(i.spec);
        return m ? { ...i, spec: `board${tier(Number(m[1]))}` } : i;
      }),
    };
  },
  /**
   * v4 -> v5: fans became parts of their own. Every case mount gets the basic fan of the case's size, and every heatsink the fan it had built in (stock:
   * a 92 mm, tower: one 120 mm, the fan fins: a 40 mm). The Full case lost a front and a top mount (140 mm fans): those and their cables go. Plugged
   * cables stay plugged, so the machine cools as before.
   */
  4: (s: SaveV4): SaveV5 => {
    if (!isObj(s.board) || !Array.isArray(s.board.devices) || !isObj(s.cables)) {
      throw new Error('save: not a valid version 4 save');
    }
    const b = s.board,
      smallest = boardSim.CASE_TIERS.findIndex((c) => c.maxBoard >= b.tier);
    const caseTier = Math.max(typeof b.caseTier === 'number' ? b.caseTier : 0, smallest);
    let next = Math.max(
      typeof b.nextId === 'number' ? b.nextId : 1,
      ...b.devices.map((d) => Number(String(d.id).replaceAll(/\D/gu, '')) + 1),
      1,
    );
    const fans: boardSim.BoardJson['devices'] = [],
      taken = new Set(b.devices.map((d) => d.slot));
    const fit = (spec: string, slot: string) => {
      if (!taken.has(slot)) {
        fans.push({ id: `dev${next++}`, spec, slot });
      }
    };
    if (boardSim.CASE_TIERS[caseTier]) {
      for (const m of boardSim.caseMounts(caseTier)) {
        fit(boardSim.basicFan(boardSim.CASE_TIERS[caseTier]!.fanSize).id, m);
      }
    }
    const builtIn: Record<string, string> = { cooler0: 'fan92', cooler1: 'fan120', vsink2: 'fan40', rsink2: 'fan40' };
    for (const d of b.devices) {
      if (builtIn[d.spec]) {
        fit(builtIn[d.spec]!, `${d.slot}.fan0`);
      }
    }
    const cables = { ...s.cables } as Record<string, boolean>;
    const mounts = new Set(boardSim.CASE_TIERS[caseTier] ? boardSim.caseMounts(caseTier) : []);
    for (const k of Object.keys(cables)) {
      if (k.startsWith('fan:') && !mounts.has(k.slice(4))) {
        delete cables[k];
      }
    }
    return {
      ...s,
      version: 5,
      board: { ...b, devices: [...b.devices, ...fans], nextId: next },
      cables: cables as boardSim.Cables,
    };
  },
  /** v2 -> v3: no storage or OS yet, so the machine keeps the reboot-per-job flow; the three new milestones start false. */
  2: (s: SaveV2): SaveV3 => {
    if (!isObj(s.progress) || !isObj(s.board)) {
      throw new Error('save: not a valid version 2 save');
    }
    return {
      ...s,
      version: 3,
      os: null,
      progress: { ...s.progress, storageInstalled: false, osInstalled: false, firstOsJob: false },
    };
  },
};

/** Bring any known older save up to the current version. Identity for current-version saves. */
export function migrate(save: unknown): unknown {
  if (!isObj(save)) {
    throw new Error('save: not an object');
  }
  const ver = save['version'];
  if (typeof ver !== 'number' || !Number.isInteger(ver)) {
    throw new TypeError('save: missing or invalid version');
  }
  let v: number = ver;
  if (v > SAVE_VERSION) {
    throw new Error(`save: version ${v} is newer than this game supports (${SAVE_VERSION})`);
  }
  if (v < 1) {
    throw new Error(`save: unknown version ${v}`);
  }
  let s: any = save;
  while (v < SAVE_VERSION) {
    const step = MIGRATIONS[v];
    if (!step) {
      throw new Error(`save: no migration from version ${v}`);
    }
    s = step(s);
    v = s.version;
  }
  return s;
}

/** Migrate and validate untrusted input (parsed JSON). Throws Error with a clear message. */
export function parseSave(input: unknown): SaveV5 {
  const s = migrate(input) as Record<string, unknown>;
  fillSaveDefaults(s);
  checkSave(s);
  return s as unknown as SaveV5;
}
