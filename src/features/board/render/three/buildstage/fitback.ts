// Fitting a new part as a Build session's script plays it: the part goes in, and the parts that go back after it follow, seen going in one by one.
import { devNode } from '@/features/board/sim/removal';
import { deviceSpec } from '@/features/board/sim/board';
import { getSpec } from '@/features/board/sim/specs';
import type { Outcome, ScriptStep } from '@/features/board/sim/buildscript';
import { playCue } from '@/app/audio/engine';
import type { Object3D } from './types';
import { inTurn, QUICK } from './tuning';
import { motionOf, refit } from './parts';
import { StageAssembly } from './assembly';

/** One step of the group a new part goes in with (`playPartIn`): its nodes and the objects built for them. */
interface PartSet {
  s: ScriptStep;
  nodes: string[];
  objs: Object3D[];
}

export abstract class StageFitBack extends StageAssembly {
  /** Does an Undo or Redo play? Its parts go in with no cue: the cue is for a step the player makes. */
  protected replaying = false;

  /**
   * The new part goes in, with the parts that go back after it (`group`: the part-in step and the put-back steps behind it). One build shows them all,
   * hidden; each is then seated in turn (a radiator with its fans as one piece). A part with an object kept for its old id keeps that object.
   */
  protected async playPartIn(job: Outcome, group: ScriptStep[]): Promise<void> {
    const [put] = group,
      last = group.at(-1);
    if (put === undefined || last === undefined) {
      return;
    }
    this.refitGroup(group, put);
    this.reach(last);
    this.holdBrought(job);
    this.rebuild();
    const sets = group.map((s) => this.partSet(s));
    for (const o of sets.flatMap((x) => x.objs)) {
      o.visible = false;
    }
    this.notePartIn(job, put, sets);
    await this.seatSets(sets);
    this.pace = 1;
  }

  /** Before the build (a patch or a build drops what is kept): each part kept for an old id stands as the new one, and the same part in the same socket too. */
  protected refitGroup(group: ScriptStep[], put: ScriptStep): void {
    for (const s of group) {
      for (const r of s.refusals) {
        this.refuse(r);
      }
      for (const [from, to] of s.ids) {
        const kept = this.takeHeld(from);
        if (kept) {
          refit(kept, to);
        }
      }
    }
    // (a part an earlier job took out may stand built yet, as for the Undo of its removal: it goes back in)
    const key = `${put.spec ?? ''}@${put.slot ?? ''}`,
      same = this.held.get(key);
    if (same) {
      this.held.delete(key);
      refit(same, put.node.slice(4));
    }
  }

  /** What the new part brought: a loop it made keeps its hoses off until they go on last; its cables stay out of sight until it is in, then run out of their hole. */
  protected holdBrought(job: Outcome): void {
    if (job.script.some((s) => s.kind === 'hoses-on')) {
      this.hosesOff = true;
    }
    for (const s of job.script) {
      if (s.kind === 'cable-run') {
        this.reeled.add(s.node.slice(6));
      }
    }
  }

  /** The nodes a step puts in (a new part's own; a part that goes back under its new ids) and their built objects. */
  protected partSet(s: ScriptStep): PartSet {
    const nodes = s.kind === 'part-in' ? [s.node] : Array.from(s.ids.values(), (id) => devNode(id));
    return { s, nodes, objs: nodes.map((n) => this.objectOf(n)).filter((o): o is Object3D => o !== null) };
  }

  /** The log lines of a fit, and its cues when the player made it: the part that left its slot, then the new one. */
  protected notePartIn(job: Outcome, put: ScriptStep, sets: PartSet[]): void {
    this.note(`Fit ${getSpec(put.spec ?? '')?.name ?? put.spec ?? put.node} in ${put.slot ?? ''}`);
    if (!this.replaying) {
      if (job.before.board.devices.some((d) => d.slot === put.slot)) {
        playCue('uninstall');
      }
      playCue('install');
    }
    for (const n of sets.slice(1).flatMap((x) => x.nodes)) {
      const d = this.board.devices.find((x) => devNode(x.id) === n);
      if (d !== undefined) {
        this.note(`Put back ${deviceSpec(d).name}`);
      }
    }
  }

  /** Each set is shown and seated in turn (a radiator and its fans together); the new part at full pace, the others quick when there are many. */
  protected async seatSets(sets: PartSet[]): Promise<void> {
    const many = sets.flatMap((x) => x.nodes).length >= 3;
    await inTurn(sets.entries(), async ([i, { s, nodes, objs }]) => {
      if (this.dead) {
        return false;
      }
      this.pace = i > 0 && many ? QUICK : 1;
      for (const o of objs) {
        o.visible = true;
      }
      if (s.with !== undefined && s.with.length > 0) {
        await this.playAll(objs, 'assembly', 'in');
        return true;
      }
      await this.seat(nodes[0] ?? s.node, motionOf(getSpec(s.spec ?? '')?.kind ?? '', s.slot ?? '', this.board));
      return true;
    });
  }
}
