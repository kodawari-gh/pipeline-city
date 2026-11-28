// What each kind's controls share (controls.ts).
import type * as threeTypes from 'three';
import { rectBox } from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { unseen } from '@/core/render/three/pick';
import type * as fans3dTypes from '../fans3d';

export interface Controls {
  root: threeTypes.Group;
  power: threeTypes.Group;
  leds: {
    on: threeTypes.MeshStandardMaterial;
    err: threeTypes.MeshStandardMaterial;
    disk: threeTypes.MeshStandardMaterial;
  };
  spins: fans3dTypes.Spin[];
}

/** An unseen plate over the power button, rising above the case's top: the button lies flat on top, so a click head on (the board view) finds it here. */
export const hitPlate = (x: number, y: number, z: number): threeTypes.Mesh =>
  unseen(
    rectBox(
      { x: x - 210, y: y - 260, w: 420, h: 260 },
      z - 210,
      z + 210,
      mat(0, { transparent: true, opacity: 0, depthWrite: false }),
    ),
  );
