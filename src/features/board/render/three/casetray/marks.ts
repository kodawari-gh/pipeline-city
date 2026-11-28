// The stamped marks beside the standoff positions (casetray3d.ts).
import { Mesh, PlaneGeometry } from 'three';
import type * as threeTypes from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mat } from '@/core/render/three/materials';
import { seeThrough } from '@/core/render/three/pick';
import { standoffs } from '@/features/room/render/desk/props/case';
import { TIER_GEO } from '../../layout/boardlayout';
import { LAYOUT_CASE } from '../../layout/layout';
import { tex } from '../casekit3d';
import { TRAY_Z } from '../wires3d';
import { PANEL } from './common';

/** The stamped marks of the form factors a standoff position serves: I (the Mini's board), M (the Micro's), A (the Mid's), E (the Full's). */
function standoffMark(x: number, y: number): string {
  return ['I', 'M', 'A', 'E']
    .filter((_, t) => t <= LAYOUT_CASE && TIER_GEO[t]?.holes.some(([a, b]) => a === x && b === y) === true)
    .join('');
}

function markMat(word: string, ink: string): threeTypes.Material {
  const t = tex(`stamp-${word}-${ink}`, 128, 64, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    c.fillStyle = ink;
    c.textBaseline = 'middle';
    c.textAlign = 'left';
    c.font = '700 52px system-ui, sans-serif';
    c.fillText(word, 2, h / 2 + 2);
  });
  return mat(0xff_ff_ff, { map: t, transparent: true, depthWrite: false, roughness: 0.7 });
}

/** Each position's stamped mark (one mesh a word, not one a position: the marks of one word share a texture). */
export function stampedMarks(ink: string): threeTypes.Object3D[] {
  const z = TRAY_Z + PANEL,
    marks = new Map<string, threeTypes.BufferGeometry[]>();
  for (const [x, y] of standoffs()) {
    const word = standoffMark(x, y),
      at = marks.get(word) ?? [];
    marks.set(word, at);
    at.push(new PlaneGeometry(104, 52).translate(x + 128, -y, z + 1));
  }
  return [...marks]
    .filter(([word]) => word !== '')
    .map(([word, at]) => {
      const o = new Mesh(mergeGeometries(at), markMat(word, ink));
      o.receiveShadow = true;
      return seeThrough(o);
    });
}
