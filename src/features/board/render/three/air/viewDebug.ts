// The airflow lens's debug lines (`view.ts`, `window.__air`): the plan's boxes and the solved flow, off unless the developer asks.
import type * as THREE from 'three';
import type { AirSim } from './build';
import { planLines } from './debug';
import type { AirPlan } from './planTypes';

export class AirDebug {
  wanted = false;
  private lines: THREE.LineSegments[] = [];

  constructor(private readonly group: THREE.Group) {}

  /** Make the lines of this plan again (none if they are not wanted). */
  sync(plan: AirPlan | null, sim: AirSim | null): void {
    this.clear();
    if (!this.wanted || !plan) {
      return;
    }
    this.lines = planLines(plan, sim ?? undefined);
    for (const l of this.lines) {
      this.group.add(l);
    }
  }

  clear(): void {
    for (const l of this.lines) {
      l.removeFromParent();
      l.geometry.dispose();
      for (const m of [l.material].flat()) {
        m.dispose();
      }
    }
    this.lines = [];
  }
}
