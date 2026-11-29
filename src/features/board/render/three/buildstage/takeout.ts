// Taking a part or a cable out, as a step of a Build session's script plays it (`playScript`): the step's motion, then its state takes the place of the
// one before (`reach`).
import { devNode } from '@/features/board/sim/removal';
import { deviceSpec } from '@/features/board/sim/board';
import { cablesLost } from '@/features/board/sim/cables';
import { OUTSIDE } from '@/features/board/sim/buildpreset';
import type { ScriptStep } from '@/features/board/sim/buildscript';
import type { InstalledDevice, Object3D } from './types';
import { CABLE_QUICK, inTurn } from './tuning';
import { motionOf } from './parts';
import { StageMotion } from './motion';

export abstract class StageTakeOut extends StageMotion {
  /** The step's state takes the place of the one before: what the step changed is now the machine as the stage reads it. */
  protected reach(s: ScriptStep): void {
    this.playing = { snapshot: s.snapshot, board: s.board, cables: s.cables, over: new Map() };
    this.panelRev++;
    this.snaps.drop();
    this.demand.ask();
  }

  /** The plug comes out as a player's hand pulls it: against its latch, free, lifted, then it falls on its cable (the built cable is hidden meanwhile). */
  protected async playCableOut(s: ScriptStep): Promise<void> {
    const id = s.node.slice(6);
    this.note(this.labelOf(s.node, 'Take out'));
    if (!OUTSIDE.has(id)) {
      await this.door(true);
    }
    this.setStep('Pull the plug out of its socket');
    if (await this.hand.pullOut(id, this.pace > 1 ? CABLE_QUICK : 1)) {
      this.reach(s);
      this.bump();
      return;
    }
    await this.play(s.node, 'cable', 'out');
    this.reach(s);
    this.rebuild();
  }

  /** A part comes out (a radiator with the fans on it, as one piece). It stays built, hidden where its way ends, kept by its id until it goes back. */
  protected async playPartOut(s: ScriptStep): Promise<void> {
    const { node } = s,
      d = this.board.devices.find((x) => devNode(x.id) === node);
    this.note(this.labelOf(node, 'Take out'));
    if (d === undefined) {
      this.reach(s);
      return;
    }
    if (s.with !== undefined && (await this.playAssemblyOut(s, d, s.with))) {
      return;
    }
    const { kind } = deviceSpec(d),
      // (a new case or board builds the machine again: nothing stays kept for it)
      obj = kind !== 'display' && kind !== 'psu' && this.shellFit === null ? this.objectOf(node) : null;
    if (obj) {
      this.keep(obj, d);
    }
    // the cables that go with the part (a supply's leads and cord, a monitor's cables) are taken back into their hole first
    await inTurn(cablesLost(this.board, d.id).values(), async (id) => {
      await this.reelIn(id);
    });
    await this.unseat(node, motionOf(kind, d.slot, this.board));
    if (this.dead) {
      return;
    }
    this.reach(s);
    if (obj) {
      obj.visible = false;
      this.bump();
      return;
    }
    this.rebuild();
    await this.coverBack(kind);
  }

  /** Keep a part that came out built, by `spec@slot` as a fit finds it again; a part that goes back finds its own by the old id (`takeHeld`). */
  protected keep(obj: Object3D, x: InstalledDevice): void {
    this.held.set(`${x.spec}@${x.slot}`, {
      obj,
      id: x.id,
      p: obj.position.clone(),
      z: obj.rotation.z,
      y: obj.rotation.y,
    });
  }

  /** A radiator comes out with the fans on it as one piece; false when one of them is not built (the part then comes out alone). */
  protected async playAssemblyOut(s: ScriptStep, d: InstalledDevice, fans: string[]): Promise<boolean> {
    const parts: { x: InstalledDevice; obj: Object3D }[] = [];
    for (const n of [s.node, ...fans]) {
      const x = this.board.devices.find((dev) => devNode(dev.id) === n),
        obj = x === undefined ? null : this.objectOf(n);
      if (x === undefined || !obj) {
        return false;
      }
      parts.push({ x, obj });
    }
    this.note(`Take out ${deviceSpec(d).name} with its ${fans.length} fan${fans.length === 1 ? '' : 's'}`);
    for (const p of parts) {
      this.keep(p.obj, p.x);
    }
    const objs = parts.map((p) => p.obj);
    await this.playAll(objs, 'assembly', 'out');
    if (this.dead) {
      return true;
    }
    this.reach(s);
    for (const o of objs) {
      o.visible = false;
    }
    this.bump();
    return true;
  }
}
