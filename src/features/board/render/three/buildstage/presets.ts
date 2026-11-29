// Preset builds and layouts, reset and clear: each a swap by the Build session, which the stage then shows.
import type { BuildLayout, BuildPreset, Shown } from '@/features/board/sim/buildspecs';
import type { BuildSession } from '@/features/board/sim/buildsession';
import type { Outcome } from '@/features/board/sim/buildscript';
import { steelCase } from './tuning';
import { StageFit } from './fit';

export abstract class StagePresets extends StageFit {
  /** A ready-made machine, built at once (no animation): `level` 0..1 picks how high a tier of each part; `ram`, `storage`, `gpus` and `npus` how many
   *  of each to fit. Parts that fit nowhere are skipped. */
  async buildPreset(p: BuildPreset): Promise<void> {
    await this.swap(async (s, left) => s.buildPreset(p, left));
  }

  /** What is in the machine now, to save under a name (`loadLayout` builds it again). */
  get layout(): BuildLayout {
    const g = this.game;
    return {
      caseTier: this.board.caseTier,
      boardTier: this.board.tier,
      parts: this.board.devices.map((d) => ({ spec: d.spec, slot: d.slot })),
      os: this.snapshot.os?.tier ?? 0,
      router: g.routerTier,
      isp: g.ispTier,
    };
  }

  /** Build a saved layout at once (no animation). Parts that no longer fit are skipped. */
  async loadLayout(l: BuildLayout, name: string): Promise<void> {
    await this.swap(async (s, left) => s.loadLayout(l, name, left));
  }

  /** A new sandbox machine: the biggest rig, as at the start. */
  async reset(): Promise<void> {
    await this.swap(async (s, left) => s.reset(left));
  }

  /** Nothing on the stage, not even a case: build up from nothing, the case first (from the shelf), then the board, then the parts. */
  async clear(): Promise<void> {
    await this.swap(async (s, left) => s.clear(left));
  }

  /** A swap by the session (one step Undo takes back), then the stage shows the game that came. */
  protected async swap(command: (session: BuildSession, left: Shown) => Promise<Outcome>): Promise<void> {
    const { session } = this;
    if (session === null || this.status.peek().busy) {
      return;
    }
    const wasSteel = steelCase(),
      done = await command(session, this.shown.peek());
    if (!this.dead) {
      this.showSwap(done, wasSteel);
    }
  }
}
