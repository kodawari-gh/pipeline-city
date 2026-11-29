// Where each socket of the board and the case is, by slot id (the 2D board's `scene.slots`): the lenses read them, and the empty ones get a drop box.
import type { Snapshot } from '@/worker/protocol';
import { BOARD_TIERS, getSpec } from '../../sim/specs';
import type * as specsTypes from '../../sim/specs';
import { tpmRect } from '@/core/render/accelart';
import { fanMounts, radiatorBay } from '@/features/room/render/desk/props/case';
import { findSlotRect } from '@/features/storage/render/drives';
import { towerFanRect } from '../cooler';
import { sinkFanRect } from '../devices';
import { bayRect } from './drivecage3d';
import {
  COOLER,
  DIMM_H,
  DIMM_W,
  DIMM_X,
  DIMM_Y,
  LAYOUT_TIER,
  MONITOR,
  PCIE_RAILS,
  PKG,
  PSU,
  RAM_SINK,
  VRM_SINK,
} from '../layout/layout';
import type * as layoutTypes from '../layout/layout';

/** Where a heatsink's fan spot `k` is, seen from the glass: the stock fan over the whole plate, a tower's on its ends, a sink's in its housing. */
function hostSpotRect(kind: string, visual: string | undefined, k: number): layoutTypes.Rect | null {
  if (kind === 'cooler') {
    return visual === 'cooler-tower' ? towerFanRect(k) : COOLER;
  }
  if (kind === 'vrm-sink' || kind === 'ram-sink') {
    return sinkFanRect(kind);
  }
  return null;
}

/** Where the board's `i`th socket of a type is. */
const SOCKETS: Readonly<Record<string, (i: number) => layoutTypes.Rect | null | undefined>> = {
  dimm: (i) => ({ x: DIMM_X(i), y: DIMM_Y(i), w: DIMM_W, h: DIMM_H }),
  cpu: () => PKG,
  cooler: () => COOLER,
  display: () => MONITOR,
  atx: () => PSU,
  'atx-plus': () => PSU,
  pcie: (i) => {
    const r = PCIE_RAILS[i];
    return r ? { x: r.x, y: r.y - 20, w: r.w, h: r.h + 40 } : null;
  },
  'vrm-sink': () => VRM_SINK,
  'ram-sink': () => RAM_SINK,
  tpm: () => tpmRect(LAYOUT_TIER),
};
/** The drive sockets, which come after the radiator bays. */
const DRIVE_SOCKETS: Readonly<Record<string, (i: number) => layoutTypes.Rect | null | undefined>> = {
  sata: (i) => bayRect(i) ?? findSlotRect(`sata${i}`),
  m2: (i) => findSlotRect(`m2${i}`),
};

/** Where each socket of the board and the case is, by slot id (the 2D board's `scene.slots`; a drive bay is its 3D tray, wider than the 2D cell). */
export function slotRects(s: Snapshot): Map<string, layoutTypes.Rect> {
  const m = new Map<string, layoutTypes.Rect>(),
    slots: Readonly<Record<string, number | undefined>> = BOARD_TIERS[s.boardTier]?.slots ?? {};
  const add = (table: typeof SOCKETS) => {
    for (const [type, of] of Object.entries(table)) {
      for (let i = 0; i < (slots[type] ?? 0); i++) {
        const r = of(i);
        if (r) {
          m.set(`${type}${i}`, r);
        }
      }
    }
  };
  add(SOCKETS);
  for (const side of ['front', 'top'] as const) {
    const bay = radiatorBay(side);
    if (bay) {
      m.set(`rad-${side}`, bay);
    }
  }
  add(DRIVE_SOCKETS);
  // the fan spots: the case's mounts, and those of the heatsinks fitted
  for (const f of fanMounts()) {
    m.set(f.id, f.rect);
  }
  for (const d of s.devices) {
    const spec = getSpec(d.spec) as { visual?: string; fanSpots?: specsTypes.FanSpots } | undefined;
    for (let k = 0; k < (spec?.fanSpots?.n ?? 0); k++) {
      const r = hostSpotRect(d.kind, spec?.visual, k);
      if (r) {
        m.set(`${d.slot}.fan${k}`, r);
      }
    }
  }
  return m;
}
