// Putting a part back as a script step plays it (`playScript`), and an assembly (a radiator with its fans) that goes back as one piece.
import type { Object3D } from 'three';
import { devNode } from '@/features/board/sim/removal';
import { getSpec } from '@/features/board/sim/specs';
import type { ScriptStep } from '@/features/board/sim/buildscript';
import { refit } from './parts';
import { StagePutBack } from './putback';

export abstract class StageAssembly extends StagePutBack {
  /** A part goes back (a radiator with its fans): the object kept for its old id is shown again under the new one, or built again. */
  protected async playPutBack(s: ScriptStep): Promise<void> {
    const name = getSpec(s.spec ?? '')?.name ?? s.spec ?? s.node;
    this.reach(s);
    if (s.with !== undefined && s.with.length > 0) {
      await this.playPutBackAssembly(s, name);
      return;
    }
    await this.playPutBackPart(s, name);
  }

  /** The radiator and its fans go back as one piece: shown again where they were (or built again), then pressed onto the panel together. */
  protected async playPutBackAssembly(s: ScriptStep, name: string): Promise<void> {
    this.note(`Put back ${name}${s.ids.size > 1 ? ' with its fans' : ''}`);
    const held = [...this.held.values()];
    if (![...s.ids.keys()].every((from) => held.some((k) => k.id === from))) {
      this.builtKey = '';
      this.rebuild();
    }
    const objs: Object3D[] = [];
    for (const [from, to] of s.ids) {
      const kept = this.takeHeld(from);
      if (kept) {
        refit(kept, to);
        objs.push(kept.obj);
      } else {
        const o = this.objectOf(devNode(to));
        if (o) {
          objs.push(o);
        }
      }
    }
    this.snaps.drop();
    this.bump();
    await this.playAll(objs, 'assembly', 'in');
  }
}
