// The keyboard's keys (`propKeyboard.ts`): the layout, the tapered caps and their legends.
import { BoxGeometry, CanvasTexture, Mesh, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace } from 'three';
import type * as threeTypes from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { anisotropy, place } from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { seeThrough } from '@/core/render/three/pick';
import { KEY_ACCENT } from './palette';

/** A key: its legend, its width in units (U), its kind (0 a letter, 1 a modifier, 2 an accent; -1 a gap, no key). */
type Key = readonly [string, number, number];
const GAP: Key = ['', 0.25, -1];
const keyRow = (s: string, kind = 0): Key[] => s.split(' ').map((k) => [k, 1, kind] as const);
/** A 75% board: the function row (a little apart), five rows of 15 U. */
const KEYS: readonly (readonly Key[])[] = [
  [
    ['Esc', 1, 2],
    GAP,
    ...keyRow('F1 F2 F3 F4', 1),
    GAP,
    ...keyRow('F5 F6 F7 F8', 1),
    GAP,
    ...keyRow('F9 F10 F11 F12', 1),
    GAP,
    ['Del', 1, 1],
  ],
  [...keyRow('` 1 2 3 4 5 6 7 8 9 0 - ='), ['Back', 2, 1]],
  [['Tab', 1.5, 1], ...keyRow('Q W E R T Y U I O P [ ]'), ['\\', 1.5, 1]],
  [['Caps', 1.75, 1], ...keyRow("A S D F G H J K L ; '"), ['Enter', 2.25, 2]],
  [['Shift', 2.25, 1], ...keyRow('Z X C V B N M , . /'), ['Shift', 1.75, 1], ['^', 1, 1]],
  [
    ['Ctrl', 1.25, 1],
    ['Win', 1.25, 1],
    ['Alt', 1.25, 1],
    ['', 6.25, 0],
    ['Alt', 1, 1],
    ['Fn', 1, 1],
    ['<', 1, 1],
    ['v', 1, 1],
    ['>', 1, 1],
  ],
];
const KEY_U = 372;
/** The keys' field: its width and depth. */
export const KEYS_W = 15 * KEY_U,
  KEYS_D = 6.25 * KEY_U;
/** A legend's ink and a cap's colour, per kind. */
const LEGEND_INK = ['#d6dbe2', '#9aa1ab', '#fff3ea'];
const CAP_COLOURS = [0x3b_40_48, 0x2b_2f_36, KEY_ACCENT];
/** The legend sheet's pixels per unit. */
const PX = 64;

/** A keycap: a box whose top is drawn in to a smaller face (the cap's taper), `w` wide and `d` deep. */
function capGeo([w, d, h]: readonly [number, number, number], inset: number): BoxGeometry {
  const g = new BoxGeometry(w, h, d),
    p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    if (p.getY(i) > 0) {
      const dx = Math.sign(p.getX(i)) * inset,
        dz = Math.sign(p.getZ(i)) * inset;
      p.setXYZ(i, p.getX(i) - dx, p.getY(i), p.getZ(i) - dz);
    }
  }
  g.computeVertexNormals();
  return g;
}

function drawLegend(c: CanvasRenderingContext2D, [label, , kind]: Key, [u, v]: readonly [number, number]): void {
  c.fillStyle = LEGEND_INK[kind] ?? '';
  c.font = `600 ${label.length > 2 ? 13 : 19}px system-ui, sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(label, u * PX, v * PX);
}

/** The sheet the legends are drawn on; none without a DOM. */
function legendSheet(): { sheet: HTMLCanvasElement | null; c: CanvasRenderingContext2D | null } {
  const sheet = typeof document === 'undefined' ? null : document.createElement('canvas');
  const c = sheet?.getContext('2d') ?? null;
  if (sheet && c) {
    sheet.width = 15 * PX;
    sheet.height = Math.round(6.25 * PX);
  }
  return { sheet, c };
}

/** One row's caps into `parts` (per kind), their legends onto `c`. */
function keyRowCaps(r: number, parts: threeTypes.BufferGeometry[][], c: CanvasRenderingContext2D | null): void {
  const U = KEY_U,
    apart = r === 0 ? 0 : 0.25;
  let u = 0;
  const kz = -KEYS_D / 2 + (r + apart) * U + U / 2;
  for (const key of KEYS[r] ?? []) {
    const [label, wu, kind] = key;
    if (kind >= 0) {
      const geo = capGeo([wu * U - 46, U - 46, 130], 42);
      geo.translate(-KEYS_W / 2 + (u + wu / 2) * U, 265, kz);
      parts[kind]?.push(geo);
      if (c && label !== '') {
        drawLegend(c, key, [u + wu / 2, r + apart + 0.5]);
      }
    }
    u += wu;
  }
}

/** The legends' sheet laid over the caps' tops. */
function legendPlane(sheet: HTMLCanvasElement): threeTypes.Object3D {
  const tex = new CanvasTexture(sheet);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = anisotropy();
  const legends = new Mesh(
    new PlaneGeometry(KEYS_W, KEYS_D),
    new MeshStandardMaterial({ map: tex, transparent: true, depthWrite: false, roughness: 0.55 }),
  );
  legends.rotation.x = -Math.PI / 2;
  legends.position.y = 332;
  return seeThrough(legends);
}

/** One geometry of the list; null when three cannot merge it (its types do not say so). */
function merged(list: threeTypes.BufferGeometry[]): threeTypes.BufferGeometry | null {
  return mergeGeometries(list, false);
}

/** The caps, merged per kind; the legends drawn on one sheet over their tops. */
export function addKeys(board: threeTypes.Group): void {
  const parts: threeTypes.BufferGeometry[][] = [[], [], []];
  const { sheet, c } = legendSheet();
  for (let r = 0; r < KEYS.length; r++) {
    keyRowCaps(r, parts, c);
  }
  for (const [k, col] of CAP_COLOURS.entries()) {
    const geo = merged(parts[k] ?? []);
    if (geo) {
      const caps = new Mesh(geo, mat(col, { roughness: 0.55 }));
      board.add(place(caps));
    }
  }
  if (sheet) {
    board.add(legendPlane(sheet));
  }
}
