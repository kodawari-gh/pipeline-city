import type { GpuSnap } from '@/worker/game/types';
import type { Theme } from '@/core/render/theme';
import * as lodApi from '@/core/render/lod/lod';
import type { Pt } from '../../../cpu/render/core/cpuplan';
import type { GpuStepKind } from '../../sim/isa/ref';

// What the card view and its parts share: the zoom levels, the fan speeds, the colours of the instruction kinds.

// Zoom levels (board scale; the card is large, up to 3800 units, so they sit below the die's): the cover fades 0.16 -> 0.28, the traces and cells
// are there with it, the names come at 0.3, the second lines and the counters at 0.6.
export const [FADE_FROM, FADE_TO] = lodApi.DEVICE_LOD.gpu.fade,
  TEXT_Z = lodApi.DEVICE_LOD.gpu.text,
  DETAIL_Z = lodApi.DEVICE_LOD.gpu.detail;
/** Fan speed in turns per second: idle (just powered, cold), and at the card's throttle point. */
const FAN_IDLE = 0.5;
export const FAN_FULL = 3.5;
/** Seen edge-on a turn is some blade spacings sliding past (the case fans do the same, a little slower). */
const BLADES_PER_TURN = 1.6;

/** `live.ts` fan speed units per turn per second (an edge-on fan slides 0.8 blade lengths per unit; a card's turn is `BLADES_PER_TURN` of them). */
export const TURNS_TO_SPEED = BLADES_PER_TURN / 0.8;

/** A card's fans may turn only while the machine runs and the card is fitted, not burnt and drawing power (a dead or unpowered card is still). */
export function cardSpins(live: boolean, d: { burnt: boolean; powerW: number } | undefined): boolean {
  return live && d !== undefined && !d.burnt && d.powerW > 0.05;
}

/** The point a fraction `f` of the way along a polyline (by length). */
export function along(pts: Pt[], f: number): Pt {
  const origin: Pt = [0, 0],
    [first = origin, ...rest] = pts;
  let prev = first,
    len = 0;
  const segs = rest.map((b) => {
    const a = prev,
      seg = Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]);
    prev = b;
    len += seg;
    return { a, b, seg };
  });
  let d = Math.max(0, Math.min(1, f)) * len;
  for (const [i, { a, b, seg }] of segs.entries()) {
    if (d <= seg || i === segs.length - 1) {
      const u = seg === 0 ? 0 : Math.min(1, d / seg);
      return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
    }
    d -= seg;
  }
  return first;
}

/** How fast a card's fans turn (turns per second): the sim's fan speed (0 to 1, from the card's heat, zero-RPM when cool), a little faster under load. */
export function fanTurns(fan: number, busy: boolean): number {
  return fan <= 0 ? 0 : FAN_IDLE + (FAN_FULL - FAN_IDLE) * Math.min(1, fan) + (busy ? 0.6 : 0);
}

const KIND_KEY: Record<GpuStepKind, 'alu' | 'ld' | 'st' | 'mul' | 'br' | 'mute'> = {
  alu: 'alu',
  ld: 'ld',
  st: 'st',
  mask: 'mul',
  br: 'br',
  sys: 'mute',
};

/** The colour of an instruction kind (the die's colours: ALU cyan, load amber, store green, branch pink). */
export function kindColor(T: Theme, kind: GpuStepKind): string {
  return T[KIND_KEY[kind]];
}

/** What a card is called while it does what, for the link block. */
export const PHASE_TEXT: Record<GpuSnap['phase'], string> = { idle: 'IDLE', in: 'LAUNCH', run: 'RUNNING', out: 'DONE' };
