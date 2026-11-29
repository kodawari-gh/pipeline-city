// The light of the blocks (see dieview.ts): blocks glow while an instruction is in them, a waiting instruction rings its block, and a miss,
// a result, the clock and a flush flash theirs.

import type { Graphics } from 'pixi.js';
import type { Block, BlockKind, CpuPlan } from '../core/cpuplan';
import type { ChipState } from './motiontypes';
import type { Marks } from './viewmarks';
import { CYCLE_MS, opColor } from './viewvalues';
import { box } from '@/core/render/ink';
import type { Theme } from '@/core/render/theme';

/** What a frame lights: the instructions on screen, the plan the replay moves on, and when things last happened. */
export interface LightsAt {
  chips: ChipState[];
  plan: CpuPlan;
  flash: Marks['flash'];
  T: Theme;
  now: number;
}

/** The colour each block with an instruction in it should glow. */
function wanted({ chips, T }: LightsAt): Map<string, string> {
  const out = new Map<string, string>();
  for (const c of chips) {
    if (c.alpha < 0.5) {
      continue;
    }
    out.set(c.host, c.flushed ? T.bad : opColor(T, c.op));
  }
  return out;
}

function hot(g: Graphics, b: Block | undefined, { k, color, w = 4 }: { k: number; color: string; w?: number }): void {
  if (b && k > 0) {
    const { x, y, w: width, h } = b.rect;
    box(g, x, y, width, h, 3, { fill: color, fa: k * 0.4, stroke: color, lw: w, sa: k });
  }
}

/** A miss, a result, the clock beat and a flush. */
function drawFlashes(g: Graphics, { plan, flash, T, now }: LightsAt): void {
  const left = (t: number, ms: number): number => Math.max(0, 1 - (now - t) / ms);
  const first = (kind: BlockKind): Block | undefined => plan.blocks.find((b) => b.kind === kind);
  hot(g, first('dcache'), { k: left(flash.miss, 1400), color: T.ld });
  hot(g, first('resultbus'), { k: left(flash.result, 450), color: T.mul, w: 3 });
  hot(g, first('clock'), { k: left(flash.clock, CYCLE_MS * 0.9) * 0.9, color: T.mute, w: 2 });
  hot(g, first('fetch'), { k: left(flash.flush, 900), color: T.bad, w: 3 });
}

export class BlockLights {
  /** How strongly each block glows. */
  private readonly glow = new Map<string, { v: number; color: string }>();
  private byId = new Map<string, Block>();

  /** The blocks of a new plan: nothing glows. */
  reset(blocks: Block[]): void {
    this.byId = new Map(blocks.map((b) => [b.id, b]));
    this.glow.clear();
  }

  clear(): void {
    this.glow.clear();
  }

  draw(g: Graphics, at: LightsAt): void {
    this.settle(wanted(at));
    g.clear();
    this.drawGlow(g);
    this.drawStalls(g, at);
    drawFlashes(g, at);
  }

  /** Blocks glow while an instruction is in them: the glow comes up fast and fades out. */
  private settle(want: Map<string, string>): void {
    for (const [id, color] of want) {
      this.glow.set(id, { v: Math.min(1, (this.glow.get(id)?.v ?? 0) + 0.2), color });
    }
    for (const [id, lit] of this.glow) {
      if (want.has(id)) {
        continue;
      }
      lit.v *= 0.9;
      if (lit.v < 0.02) {
        this.glow.delete(id);
      }
    }
  }

  private drawGlow(g: Graphics): void {
    for (const [id, { v, color }] of this.glow) {
      const b = this.byId.get(id);
      if (b) {
        const { x, y, w, h } = b.rect;
        box(g, x, y, w, h, 3, { fill: color, fa: 0.16 * v, stroke: color, lw: 2.5, sa: 0.55 * v });
      }
    }
  }

  private drawStalls(g: Graphics, { chips, T }: LightsAt): void {
    for (const c of chips) {
      if (!c.stalled || c.alpha < 0.5) {
        continue;
      }
      const b = this.byId.get(c.host);
      if (b) {
        const { x, y, w, h } = b.rect;
        box(g, x, y, w, h, 3, { stroke: T.ld, lw: 3, sa: 0.8 });
      }
    }
  }
}
