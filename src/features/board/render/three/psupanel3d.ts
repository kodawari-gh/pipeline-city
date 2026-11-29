// The power supply's east end (psu3d.ts): the modular panel, its sockets and their names.
import type { Group } from 'three';
import { rectBox } from '@/core/render/three/geometry';
import type * as layoutTypes from '../layout/layout';
import { decalX } from './casekit3d';
import { word } from './gpukit3d';
import { decalMat } from './pcbmask3d';
import { MM, isAtx } from './psuform3d';
import type * as formTypes from './psuform3d';
import { socketFace, warningSticker } from './psulabel3d';

const P = 4.2 * MM,
  ROW_H = 2 * P + 1.6 * MM,
  PITCH = ROW_H + 9 * MM,
  GAP = 3 * MM,
  GROUP_GAP = 6 * MM;

/** A socket's width across `cols` columns. */
const socketWidth = (cols: number): number => cols * P + 1.6 * MM;

/** One modular socket on the east face at `x` (the face), its top edge at layout `y`, from depth `z` across `cols` columns: the housing, its cavities, its latch's ramp. */
function socket(
  g: Group,
  { x, y, z }: { x: number; y: number; z: number },
  { cols, M }: { cols: number; M: formTypes.PsuMats },
): void {
  const w = socketWidth(cols),
    h = 2 * P + 1.6 * MM,
    d = 2.4 * MM;
  g.add(rectBox({ x, y, w: d, h }, z, z + w, M.plastic));
  const face = decalMat(socketFace(cols), { rough: 0.6 });
  g.add(decalX(x + d + 1, { y0: y, y1: y + h, z0: z, z1: z + w }, 1, face));
  const latch = { x, y: y - 1.4 * MM, w: d + 0.8 * MM, h: 1.4 * MM };
  g.add(rectBox(latch, z + w / 2 - 1.8 * MM, z + w / 2 + 1.8 * MM, M.plastic));
}

/** The modular panel's sockets, by row, as [label, column counts]: what each supply's leads plug into. */
function panelRows(F: layoutTypes.PsuForm, visual: string): [string, number[]][][] {
  if (isAtx(F)) {
    return [
      [
        ['MB', [9, 5]],
        ['CPU / PCI-E', [4, 4, 4]],
      ],
      [
        ['CPU / PCI-E', [4, 4, 4]],
        ['SATA / PERIF.', [3, 3, 3, 3]],
      ],
    ];
  }
  const top: [string, number[]][] = [
    ['MB', [9, 5]],
    ['CPU', [4]],
  ];
  return [top, [['SATA / PERIF.', visual === 'psu-mid' ? [3, 3, 3] : [3, 3]]]];
}

/** A group's name under its sockets, which span the depths `z0` to `z1`. */
function groupName(
  g: Group,
  { x, y }: { x: number; y: number },
  { label, z0, z1 }: { label: string; z0: number; z1: number },
): void {
  const ty = y + ROW_H + 3.2 * MM,
    tw = z1 - z0,
    t = word(`psu-${label}`, label, { w: 512, h: 64, ink: '#d9dcdf', weight: 600 }),
    span = { y0: ty - 1.6 * MM, y1: ty + 1.6 * MM, z0: z0 + tw / 2 - 12.8 * MM, z1: z0 + tw / 2 + 12.8 * MM };
  g.add(decalX(x + 1, span, 1, decalMat(t, { cut: true })));
}

/** One row of the panel, its top at `y`, from the depth `z` toward the tray: each group's sockets and its name. */
function panelRow(
  g: Group,
  { x, y, z }: { x: number; y: number; z: number },
  { row, M }: { row: [string, number[]][]; M: formTypes.PsuMats },
): void {
  let at = z;
  for (const [label, groups] of row) {
    const z1 = at;
    for (const cols of groups) {
      at -= socketWidth(cols);
      socket(g, { x, y, z: at }, { cols, M });
      at -= GAP;
    }
    groupName(g, { x, y }, { label, z0: at + GAP, z1 });
    at -= GROUP_GAP - GAP;
  }
}

/**
 * The east end: the modular panel's bezel, its sockets in two rows from the glass side, each group's name under it, the warning sticker; the block
 * stands in the middle of the face over the fan's skirt (`cav`).
 */
export function modularPanel(
  g: Group,
  b: formTypes.PsuBox,
  { F, visual, cav, M }: { F: layoutTypes.PsuForm; visual: string; cav: number; M: formTypes.PsuMats },
): void {
  const x = b.x + b.w,
    m = 6 * MM,
    skirt = Math.max(4 * MM, cav);
  g.add(rectBox({ x, y: b.y + 4 * MM, w: 0.8 * MM, h: b.h - 4 * MM - skirt }, b.z0 + 4 * MM, b.z1 - 4 * MM, M.bezel));
  const x0 = x + 0.8 * MM,
    block = PITCH + ROW_H + 16 * MM,
    top = b.y + 4 * MM + (b.h - 4 * MM - skirt - block) / 2;
  for (const [r, row] of panelRows(F, visual).entries()) {
    panelRow(g, { x: x0, y: top + r * PITCH, z: b.z1 - m }, { row, M });
  }
  // the warning sticker under the sockets
  const sy = top + PITCH + ROW_H + 9 * MM,
    span = { y0: sy, y1: sy + 7 * MM, z0: b.z1 - m - 30 * MM, z1: b.z1 - m },
    warn = decalMat(warningSticker(), { rough: 0.6 });
  g.add(decalX(x0 + 1, span, 1, warn));
}
