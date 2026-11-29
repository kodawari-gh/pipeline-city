// The passives and the LED of the TPM module (`tpmcopper.ts`): where each lies and the two pads under it.
import type { Rect } from '../../board/render/layout/layout';
import * as tpmlayout from './tpmlayout';
import type { Pt } from './tpmtrace';

/** An SMD pad on the top: its part's pin (`U1.5`, `C1.2`), net, rect and centre. */
export interface Pad {
  id: string;
  net: string;
  r: Rect;
  c: Pt;
}
/** A passive or the LED on the top: designator, package, kind, centre, turned along y, value, the nets of its two ends (west or north first). */
export interface Part {
  ref: string;
  pkg: '0402' | '0603';
  kind: 'cap' | 'res' | 'led';
  x: number;
  y: number;
  turn: boolean;
  value: string;
  nets: [string, string];
}

const MM = 23;
/** A passive's two pads (west or north first), a hair past its tinned ends. */
function partPads(p: Pick<Part, 'x' | 'y' | 'pkg' | 'turn'>): [Rect, Rect] {
  const [l, w] = p.pkg === '0603' ? [1.6 * MM, 0.8 * MM] : [MM, 0.5 * MM],
    e = l * 0.3,
    k = 2;
  const end = (s: number): Rect =>
    p.turn
      ? { x: p.x - w / 2 - k, y: p.y + s * (l / 2 - e / 2) - e / 2 - k, w: w + 2 * k, h: e + 2 * k }
      : { x: p.x + s * (l / 2 - e / 2) - e / 2 - k, y: p.y - w / 2 - k, w: e + 2 * k, h: w + 2 * k };
  return [end(-1), end(1)];
}
/** How far a passive's pad centre lies from its own centre. */
const padOff = (pkg: Part['pkg']): number => (pkg === '0603' ? 1.6 : 1) * MM * 0.35;

/** The caps: the bulk cap on the trunk by contact 1 (at x `p1x`), a 100 nF cap each side of it at the chip's west end, the standby rail's by contact 14 (`p14`). */
function caps(pcb: Rect, p1x: number, [p14x, p14y]: Pt): Part[] {
  const small = { pkg: '0402', kind: 'cap', turn: true, value: '100n' } as const;
  return [
    {
      ref: 'C1',
      pkg: '0603',
      kind: 'cap',
      x: p1x - padOff('0603'),
      y: pcb.y + 150,
      turn: false,
      value: '1u',
      nets: ['GND', '+3V'],
    },
    { ref: 'C2', ...small, x: pcb.x + 75, y: pcb.y + 72, nets: ['GND', '+3V'] },
    { ref: 'C3', ...small, x: pcb.x + 75, y: pcb.y + 118, nets: ['+3V', 'GND'] },
    { ref: 'C4', ...small, x: p14x + 36, y: p14y + padOff('0402'), nets: ['+3VSB', 'GND'] },
  ];
}

/** The module's parts: the caps, the PP pull-down and the LED's resistor by the chip's east end (at `yPP`, `yGPIO`), the LED by the east edge. */
export function tpmPassives(
  geo: tpmlayout.TpmGeo,
  { p1, p14, yPP, yGPIO }: { p1: Pt; p14: Pt; yPP: number; yGPIO: number },
): Part[] {
  const { pcb } = geo,
    L = tpmlayout.tpmLed(geo),
    res = { pkg: '0402', kind: 'res', turn: false } as const;
  return [
    ...caps(pcb, p1[0], p14),
    { ref: 'R1', ...res, x: pcb.x + 340, y: yPP, value: '10k', nets: ['PP', 'GND'] },
    { ref: 'R2', ...res, x: pcb.x + 366, y: yGPIO, value: '330', nets: ['GPIO', 'LED'] },
    { ref: 'D1', pkg: '0603', kind: 'led', x: L.x, y: L.y, turn: true, value: 'red', nets: ['LED', 'GND'] },
  ];
}

/** The two pads under each part. */
export const passivePads = (parts: Part[]): Pad[] =>
  parts.flatMap((q) =>
    partPads(q).map((r, i) => ({
      id: `${q.ref}.${i + 1}`,
      net: q.nets[i === 0 ? 0 : 1],
      r,
      c: [r.x + r.w / 2, r.y + r.h / 2] as const,
    })),
  );
