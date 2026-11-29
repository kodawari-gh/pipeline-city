// The top I/O panel by the front edge (controls.ts): the Micro a flush round button in a white light ring, the Mid a hexagonal button in an
// RGB ring and a light-mode button, the Full tower a machined aluminium knob in a pink ring.
import { Mesh, TorusGeometry } from 'three';
import type * as threeTypes from 'three';
import { SEG, post, rectBox, softBox } from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { seeThrough } from '@/core/render/three/pick';
import { CASE } from '../../layout/layout';
import { brushed, FRONT, tiled } from '../casekit3d';
import { glowMat, light } from '../fans3d';
import type * as commonTypes from './common';
import { hitPlate } from './controlPanel';
import type * as controlPanelTypes from './controlPanel';
import { frontPorts } from './controlPorts';

type CaseKind = commonTypes.Frame['kind'];

/** The button's place: its x, the panel's top (layout y) and its depth. */
interface At {
  x: number;
  y: number;
  z: number;
}

function panelMat(k: CaseKind): threeTypes.Material {
  if (k === 'show') {
    return mat(0x2a_2d_32, { map: tiled(brushed(), 1, 6), metalness: 0.6, roughness: 0.4 });
  }
  return mat(k === 'gamer' ? 0x10_14_20 : 0x0c_0d_10, { roughness: 0.55, metalness: 0.2 });
}

/** The panel, and the gaming case's light line along it. */
function panel(c: controlPanelTypes.Controls, f: commonTypes.Frame, at: { x: number; y: number }): void {
  const { x, y } = at,
    z0 = FRONT - 2050,
    z1 = FRONT - 360;
  c.root.add(softBox({ x: x - 140, y, w: 280, h: 16 }, z0, z1, panelMat(f.kind), 6));
  if (f.kind === 'gamer') {
    const line = glowMat(f.acc, 0x15_12_1f);
    const strip = rectBox({ x: x + 118, y: y - 2, w: 8, h: 4 }, z0 + 40, z1 - 40, line);
    c.root.add(seeThrough(strip));
    c.spins.push(light(line, f.acc, 1.6));
  }
}

function powerButton(power: threeTypes.Group, k: CaseKind, { x, y, z }: At): void {
  if (k === 'matte') {
    const m = mat(0x1d_1e_22, { roughness: 0.7 });
    power.add(post({ x, y, z, r: 100, h: 14, sides: SEG.ring }, m));
  } else if (k === 'gamer') {
    const body = mat(0x1d_1e_22, { metalness: 0.6, roughness: 0.35 }),
      knob = mat(0x2a_2d_32, { metalness: 0.6, roughness: 0.3 });
    power.add(post({ x, y, z, r: 120, h: 34, sides: SEG.hexNut }, body));
    power.add(post({ x, y: y - 34, z, r: 70, h: 6, sides: SEG.hexNut }, knob));
  } else {
    const alu = mat(0xb9_ba_bf, { map: tiled(brushed(), 2, 1), metalness: 0.8, roughness: 0.28 });
    const base = mat(0x95_9a_a3, { metalness: 0.8, roughness: 0.4 });
    power.add(
      post({ x, y, z, r: 128, h: 22, sides: SEG.fineDisc }, base),
      post({ x, y: y - 22, z, r: 118, h: 26, sides: SEG.fineDisc }, alu),
    );
  }
}

const RING_R: Partial<Record<CaseKind, number>> = { show: 142, gamer: 136 };

/** The light ring round the button. */
function powerRing(k: CaseKind, on: threeTypes.Material, { x, y, z }: At): Mesh {
  const gamer = k === 'gamer';
  const torus = new TorusGeometry(RING_R[k] ?? 112, gamer ? 9 : 7, SEG.smallDisc, gamer ? SEG.hexNut : SEG.wideDisc);
  const ring = new Mesh(torus, on);
  ring.rotation.x = Math.PI / 2;
  if (gamer) {
    ring.rotation.z = Math.PI / 6;
  }
  ring.position.set(x, -y + 4, z);
  return ring;
}

/** The panel with its button, lights and ports; the gaming case's sits behind its mesh cap (`cap`). */
export function topControls(
  c: controlPanelTypes.Controls,
  f: commonTypes.Frame,
  front: { ex: number; cap: number },
): void {
  const { root, power, leds } = c,
    k = f.kind,
    x = front.ex - (k === 'gamer' ? front.cap + 260 : 520),
    y = CASE.y - 14,
    z = FRONT - 650;
  panel(c, f, { x, y });
  powerButton(power, k, { x, y, z });
  power.add(hitPlate(x, y, z));
  const ring = powerRing(k, leds.on, { x, y, z });
  root.add(power, seeThrough(ring));
  const status = (dz: number, m: threeTypes.Material) =>
    seeThrough(post({ x, y, z: z - dz, r: 16, h: 6, sides: SEG.part }, m));
  root.add(status(230, leds.err), status(300, leds.disk));
  frontPorts(root, k, { x, y, z: z - 430 });
}
