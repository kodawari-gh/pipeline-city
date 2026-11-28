// The Mid's top (case3d.ts): the mesh cap on the cut top front corner, the slanted vents along the top strip.
import { BoxGeometry, ExtrudeGeometry, Group, Mesh, PlaneGeometry, Shape, Vector2 } from 'three';
import { instanced, place } from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { CASE_D, CASE_Z } from '@/features/room/render/three/roomplan';
import { CASE, CASE_PANEL } from '../../layout/layout';
import { FRONT, perforation } from '../casekit3d';
import type * as ctxTypes from './ctx';
import { GAMER_CAP } from './looks';

/** The cap's punched sheet, its holes tiled over `len` by `d`. */
function capSheet(len: number, d: number) {
  const t = perforation('mesh')?.clone() ?? null;
  if (t) {
    t.needsUpdate = true;
    t.repeat.set(len / 36, d / 36);
  }
  return mat(0x2a_2d_32, {
    map: t,
    alphaTest: 0.5,
    alphaToCoverage: true,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    metalness: 0.5,
    roughness: 0.45,
  });
}

/** The slanted vents along the top strip. */
export function slantedVents({ side, dark }: ctxTypes.CaseCtx, nv: number): void {
  const lean = 70,
    pitch = 78,
    sw = pitch * 0.5,
    sh = 200,
    par = new Shape([new Vector2(lean, 0), new Vector2(lean + sw, 0), new Vector2(sw, -sh), new Vector2(0, -sh)]);
  const sg = new ExtrudeGeometry(par, { depth: 6, bevelEnabled: false });
  const spots = Array.from({ length: nv }, (_, k) => ({
    x: -2250 + k * pitch,
    y: -(CASE_PANEL.y + 110),
    z: FRONT - 4,
  }));
  side.add(instanced(sg, dark, spots));
}

/** The punched sheet over its dark backing, between two side rails. */
export function gamerCap({ root, dark }: ctxTypes.CaseCtx): void {
  const len = GAMER_CAP * Math.SQRT2,
    d = CASE_D - 160,
    cx = CASE.x + CASE.w - GAMER_CAP / 2,
    cyw = -(CASE.y + GAMER_CAP / 2);
  const cap = new Group();
  cap.position.set(cx + 5, cyw + 5, CASE_Z + CASE_D / 2);
  cap.rotation.z = -Math.PI / 4;
  const capBack = new Mesh(new PlaneGeometry(len - 40, d), dark),
    capMesh = new Mesh(new PlaneGeometry(len - 40, d), capSheet(len, d));
  capBack.rotation.x = -Math.PI / 2;
  capMesh.rotation.x = -Math.PI / 2;
  capBack.position.y = -4;
  cap.add(capBack, capMesh);
  for (const s of [-1, 1]) {
    const rail = place(new Mesh(new BoxGeometry(len, 24, 40), mat(0x2a_2d_32, { metalness: 0.6, roughness: 0.35 })));
    rail.position.z = (s * d) / 2;
    cap.add(rail);
  }
  root.add(cap);
}
