// The airflow lens's water (`view.ts`): the coolant as a liquid, made once the machine has a loop.
import type * as THREE from 'three';
import { COOLER_AIR } from '../cooler3d';
import type { Machine3D } from '../machine3d';
import * as water from './water';
import { waterNet } from './waternet';

export class AirWater {
  /** The coolant as a liquid, made when the machine has a loop; `tried`: it has been looked for since the last rebuild. */
  private water: water.Water | null = null;
  private tried = false;

  constructor(private readonly group: THREE.Group) {}

  /** Per frame (`WaterFrame`); `now` null: the machine has no loop. */
  frame(view: { cam: THREE.PerspectiveCamera; pxH: number }, machine: Machine3D, now: water.WaterFrame | null): void {
    // the water: made once the machine has a loop (its hoses are built by then), still when the pump is off
    if (now && !this.water && !this.tried) {
      this.make(machine);
    }
    if (this.water) {
      this.water.mesh.visible = now !== null;
      if (now) {
        this.water.frame(view.cam, view.pxH, now);
      }
    }
  }

  private make(machine: Machine3D): void {
    this.tried = true;
    const net = waterNet(machine.loopPaths(), machine.loopRadiator(), COOLER_AIR.pump);
    if (net) {
      this.water = new water.Water(net);
      this.group.add(this.water.mesh);
    }
  }

  release(): void {
    this.water?.dispose();
    this.water = null;
    this.tried = false;
  }
}
