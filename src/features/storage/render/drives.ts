import * as boardLayout from '../../board/render/layout/layout';
import { m2Stick } from '../../board/render/layout/pins';
import { must } from '../../board/render/layout/geoBase';
import type { Theme } from '@/core/render/theme';

// Drive geometry, shared by the static casing (`drivecasing.ts`, `driveArt`) and the parts that move while the drive is busy
// (`drivelive.ts`, `drawDriveLive`). All geometry is in world units.

export type DriveKind = 'hdd' | 'ssd-sata' | 'ssd-nvme';

/** Every other visual is a hard disk. */
const SSD_KINDS = new Map<string, DriveKind>([
  ['ssd-nvme', 'ssd-nvme'],
  ['ssd-sata', 'ssd-sata'],
]);
export const driveKindOf = (visual: string): DriveKind => SSD_KINDS.get(visual) ?? 'hdd';

/** Index of a slot id: sata3 -> 3, m21 -> 1 (the number after the type). */
const slotIndex = (slot: string): number => Number(slot.replace(/^(?:sata|m2)/u, '')) || 0;

/** The SATA drives are drawn at this design size (a cell of 700 x 500) and scaled to the cell of the cage. */
const DESIGN_W = 700;
export const driveScale = (): number => boardLayout.CELL_W / DESIGN_W;
/** Body of a SATA drive in design coordinates (relative to its cell). */
export const bodyLocal = (kind: DriveKind): boardLayout.Rect =>
  kind === 'hdd' ? { x: 46, y: 28, w: 640, h: 444 } : { x: 46, y: 78, w: 520, h: 344 };

/** How far an NVMe stick's gold fingers reach west of its body (into the socket). */
export const NVME_FINGERS = 46;

/** The cage cell of a SATA slot. */
const bayCell = (slot: string): boardLayout.Rect => must(boardLayout.BAY_CELLS[slotIndex(slot)], `bay cell of ${slot}`);

/**
 * Body rect of a drive of this kind sitting in a cage cell (SATA) or on an M.2 slot, in world coordinates. An NVMe stick's body is its PCB east
 * of the fingers (`m2Stick` less `NVME_FINGERS`): 80 x 22 mm in all, its notch on the slot's standoff.
 */
export function driveBody(kind: DriveKind, slot: string): boardLayout.Rect {
  if (kind === 'ssd-nvme') {
    const s = m2Stick(boardLayout.M2_SLOTS[slotIndex(slot)] ?? must(boardLayout.M2_SLOTS[0], 'M.2 slot'));
    return { x: s.x + NVME_FINGERS, y: s.y, w: s.w - NVME_FINGERS, h: s.h };
  }
  const c = bayCell(slot),
    k = driveScale(),
    b = bodyLocal(kind);
  return { x: c.x + b.x * k, y: c.y + b.y * k, w: b.w * k, h: b.h * k };
}

/** Cell/slot rect that a drive of this slot occupies (drop target); undefined when the layout has no such cell or slot. */
export const findSlotRect = (slot: string): boardLayout.Rect | undefined =>
  (slot.startsWith('m2') ? boardLayout.M2_SLOTS : boardLayout.BAY_CELLS)[slotIndex(slot)];

/** `findSlotRect` of a slot that the layout must have. */
export const slotRect = (slot: string): boardLayout.Rect => must(findSlotRect(slot), `rect of slot ${slot}`);

export const metal = (_T: Theme): string => '#2c3548';
export const metalHi = (_T: Theme): string => '#3a4660';
