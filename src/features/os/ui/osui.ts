// OS menu, pure logic (no DOM, no signals): the spool settings model and the resource monitor (docs/OS.md "OS menu").
// The monitor reads the whole machine out of the snapshot in one list, each part with its load and a level (the rows are
// built in `osrows.ts`), and names the worst one as the bottleneck with what to do about it.

import type { Snapshot } from '@/worker/game/game';
import type { Level } from '@/core/ui/logic';
import type { IconName } from '../../economy/ui/shop/picker';
import { cpuRow, diskRows, fmtBytes, netRow, psuRow, queueRow, ramRow, vrmRow } from './osrows';

export { fmtBytes } from './osrows';

type ResId = 'cpu' | 'vrm' | 'ram' | 'psu' | 'queue' | 'net' | `disk:${string}`;

export interface ResRow {
  id: ResId;
  label: string;
  icon: IconName;
  /** Load 0..1 (the bar), or null when the part has no meaningful load. */
  load: number | null;
  /** The headline number next to the bar, and the small print under it. */
  text: string;
  detail: string;
  level: Level;
  /** What is wrong and what to do about it, for a row that is not `ok`. */
  advice?: string | undefined;
}

export interface Bottleneck {
  id: ResId;
  label: string;
  level: Level;
  text: string;
}

/** Every part of the machine, in the order data and work flow through it. Empty without a CPU. */
export function resourceRows(s: Snapshot): ResRow[] {
  return [cpuRow(s), vrmRow(s), ramRow(s), ...diskRows(s), netRow(s), queueRow(s), psuRow(s)].filter(
    (r): r is ResRow => r !== null,
  );
}

const RANK: Record<Level, number> = { ok: 0, warn: 1, bad: 2 };

/** The worst part: bad before warn, then the most loaded. Null when every part is fine. */
export function bottleneck(rows: ResRow[]): Bottleneck | null {
  let best: ResRow | null = null;
  for (const r of rows) {
    if (r.level === 'ok') {
      continue;
    }
    if (
      !best ||
      RANK[r.level] > RANK[best.level] ||
      (RANK[r.level] === RANK[best.level] && (r.load ?? 0) > (best.load ?? 0))
    ) {
      best = r;
    }
  }
  return best && { id: best.id, label: best.label, level: best.level, text: best.advice ?? best.text };
}

// ---------- spool settings ----------

interface SpoolDriveRow {
  deviceId: string;
  label: string;
  home: boolean;
  on: boolean;
  why: string | null;
  slots: number;
  freeText: string;
  canToggle: boolean;
}
export interface SpoolModel {
  slots: number;
  max: number;
  /** The slider value: slots wanted (the max when automatic). */
  wanted: number;
  auto: boolean;
  used: number;
  drives: SpoolDriveRow[];
  /** The machine is on: a change waits for the next power-on. */
  pending: boolean;
}

export function spoolModel(s: Snapshot): SpoolModel | null {
  const { os } = s;
  if (!os?.config) {
    return null;
  }
  const c = os.config;
  return {
    slots: os.spool.slots,
    max: c.spoolMax,
    wanted: c.spoolWanted ?? c.spoolMax,
    auto: c.spoolWanted === null,
    used: os.spool.used,
    pending: s.powered,
    drives: c.drives.map((d) => ({
      deviceId: d.deviceId,
      label: `${d.name} (${d.slot})`,
      home: d.home,
      on: d.on,
      why: d.why,
      slots: d.slots,
      freeText: `${fmtBytes(d.freeBytes)} free`,
      canToggle: d.on || (d.why ?? '') === '',
    })),
  };
}

// ---------- disk allocation ----------

export interface AllocDrive {
  deviceId: string;
  label: string;
  home: boolean;
  /** Bytes of the bar: the OS image, the other files, the spool slots, the free rest (they add up to `capacity`). */
  capacity: number;
  osBytes: number;
  usedBytes: number;
  spoolBytes: number;
  /** Datasets of cloud contracts, and the room reserved for them beyond what they fill (the reserve is null when there is none). */
  dataBytes: number;
  reserveBytes: number | null;
  reserveFree: number;
  freeBytes: number;
  /** Spool slots this drive holds now, the most it could hold, and the allocation asked for (null: automatic). */
  slots: number;
  max: number;
  alloc: number | null;
  /** Why the drive cannot hold spool, or null. */
  why: string | null;
  /** The drive is not formatted for the OS (it holds nothing yet), and why it cannot be formatted right now (null: it can). */
  needsFormat: boolean;
  formatWhy: string | null;
}
export interface AllocModel {
  drives: AllocDrive[];
  slotBytes: number;
  /** Slots in use by all drives and the most the kernel table allows. */
  total: number;
  cap: number;
  pending: boolean;
}

export function allocModel(s: Snapshot): AllocModel | null {
  const { os } = s;
  if (!os?.config) {
    return null;
  }
  const { slotBytes } = os.spool;
  const drives = os.config.drives.map((d): AllocDrive => {
    const spoolBytes = d.slots * slotBytes;
    const other = Math.max(0, d.usedBytes - d.osBytes - d.dataBytes);
    const reserveFree = d.reserveBytes === null ? 0 : Math.max(0, d.reserveBytes - d.dataBytes);
    return {
      deviceId: d.deviceId,
      label: `${d.name} (${d.slot})${d.home ? ' (OS)' : ''}`,
      home: d.home,
      capacity: d.capacityBytes,
      osBytes: d.osBytes,
      usedBytes: other,
      spoolBytes,
      dataBytes: d.dataBytes,
      reserveBytes: d.reserveBytes,
      reserveFree,
      freeBytes: Math.max(0, d.capacityBytes - d.osBytes - other - d.dataBytes - reserveFree - spoolBytes),
      slots: d.slots,
      max: d.maxSlots,
      alloc: d.alloc,
      why: d.why,
      needsFormat: d.needsFormat,
      formatWhy: d.formatWhy,
    };
  });
  return {
    drives,
    slotBytes,
    total: drives.reduce((a, d) => a + d.slots, 0),
    cap: os.config.spoolMax,
    pending: s.powered,
  };
}
