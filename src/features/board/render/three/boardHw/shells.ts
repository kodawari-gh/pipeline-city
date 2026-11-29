// The connector shells behind the openings of the rear I/O shield, and the stacks they make on the board (boardhw3d.ts).
import { BOARD_Z } from '@/features/room/render/three/roomplan';
import { IO_PORTS } from '../../layout/boardlayout';
import type { IoPort } from '../../layout/pins';
import { IO_EXTRA, IO_HALF, IO_Z, fitted, legacyIo } from './ports';
import type * as portsTypes from './ports';

/** A rear port's shell where it passes through the rear wall to the shield: layout y and depth spans (a round one is a barrel that fills them). */
export interface IoShell {
  y0: number;
  y1: number;
  z0: number;
  z1: number;
  round: boolean;
  m: 'steel' | 'plastic' | 'gold';
  hollow?: boolean;
}

interface Square {
  y: number;
  /** Half the width (layout y). */
  h: number;
  /** The depth span over the board. */
  z: readonly [number, number];
  m?: IoShell['m'];
}
function square({ y, h, z: [z0, z1], m = 'steel' }: Square): IoShell {
  return { y0: y - h, y1: y + h, z0: BOARD_Z + z0, z1: BOARD_Z + z1, round: false, m };
}
function round(y: number, z: number, { r, m }: { r: number; m: IoShell['m'] }): IoShell {
  return { y0: y - r, y1: y + r, z0: BOARD_Z + z - r, z1: BOARD_Z + z + r, round: true, m };
}

function portShell({ kind, y }: IoPort): IoShell {
  if (kind === 'jack') {
    return round(y, IO_Z.jack, { r: 26, m: 'plastic' });
  }
  if (kind === 'rj45') {
    return { ...square({ y, h: IO_HALF.rj45, z: IO_Z.rj45 }), hollow: true };
  }
  if (kind === 'usb') {
    return square({ y, h: IO_HALF.usb, z: IO_Z.usb });
  }
  return square({ y, h: IO_HALF.video, z: IO_Z.video });
}

function legacyShell(l: portsTypes.LegacyPort): IoShell {
  return l.kind === 'din'
    ? round(l.y, IO_Z.legacy, { r: 34, m: 'steel' })
    : square({ y: l.y, h: l.len / 2 + 16, z: [IO_Z.legacy - 60, IO_Z.legacy + 60] });
}

/** The better boards' extras. */
function extraShells(tier: number): IoShell[] {
  const out: IoShell[] = [],
    button = { r: 18, m: 'plastic' } as const;
  if (tier >= 2) {
    out.push(round(IO_EXTRA.bios, IO_Z.jack, button));
  }
  if (tier >= 3) {
    out.push(round(IO_EXTRA.clr, IO_Z.jack, button));
    for (const z of IO_EXTRA.wifi.z) {
      out.push(round(IO_EXTRA.wifi.y, z, { r: 14, m: 'gold' }));
    }
    const { y, z } = IO_EXTRA.optical;
    out.push(
      square({ y, h: 20, z: [z - 20, z + 20], m: 'plastic' }),
      square({ y: IO_EXTRA.usbc.y, h: 20, z: IO_EXTRA.usbc.z }),
    );
  }
  return out;
}

/** The shells behind every opening the shield of this tier has (the fitted ports, the legacy ports, the extras). */
export function ioShells(feat: portsTypes.IoFeatures, tier: number): IoShell[] {
  return [
    ...IO_PORTS.filter((p) => fitted(p, feat)).map((p) => portShell(p)),
    ...legacyIo(tier).map((l) => legacyShell(l)),
    ...extraShells(tier),
  ];
}

/** A stack of connectors standing on the board behind the shield: the shells whose spans meet share one housing (layout y, its top; `base`: the audio block's top under a steel housing, 0 none). */
export interface IoStack {
  y0: number;
  y1: number;
  top: number;
  base: number;
  shells: IoShell[];
}
export function ioStacks(shells: IoShell[]): IoStack[] {
  const out: IoStack[] = [];
  for (const s of shells.toSorted((a, b) => a.y0 - b.y0)) {
    const last = out.at(-1),
      top = s.z1 + 24,
      base = s.m === 'plastic' ? top : 0;
    if (last && s.y0 < last.y1 + 12) {
      Object.assign(last, {
        y1: Math.max(last.y1, s.y1),
        top: Math.max(last.top, top),
        base: Math.max(last.base, base),
      }).shells.push(s);
    } else {
      out.push({ y0: s.y0, y1: s.y1, top, base, shells: [s] });
    }
  }
  return out;
}
