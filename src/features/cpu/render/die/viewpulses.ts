// The instructions between the blocks (see dieview.ts). An instruction between two blocks is a pulse on the wires, in its class colour with
// a halo in its own colour and a short tail; there are no boxes on the die. Inside a block it is what the block shows (a symbol filling, a
// cell, the block glowing).

import type { Graphics } from 'pixi.js';
import * as diepulse from './diepulse';
import type { ChipState } from './motiontypes';
import { idColor } from './tokentext';
import { opColor } from './viewvalues';
import type { Theme } from '@/core/render/theme';

export class Pulses {
  /** The state of each pulse (its tail), by chip key. */
  private readonly dots = new Map<string, diepulse.Dot>();

  constructor(private readonly g: Graphics) {}

  clear(): void {
    this.dots.clear();
    this.g.clear();
  }

  draw(chips: ChipState[], T: Theme): void {
    const seen = new Set<string>();
    this.g.clear();
    for (const c of chips) {
      this.pulse(c, seen, T);
    }
    for (const k of this.dots.keys()) {
      if (!seen.has(k)) {
        this.dots.delete(k);
      }
    }
  }

  private pulse(st: ChipState, seen: Set<string>, T: Theme): void {
    // a pulse runs on the die's traces only: with no trace between the two blocks there is none (the blocks light instead)
    const moving = st.from !== undefined && st.from !== st.to && st.wx !== undefined;
    diepulse.drawPulse(
      this.g,
      { dots: this.dots, seen },
      {
        key: st.key,
        x: st.wx ?? st.x,
        y: st.wy ?? st.y,
        moving,
        e: st.e,
        alpha: st.alpha,
        core: st.flushed ? T.bad : opColor(T, st.op),
        halo: idColor(st.id),
      },
    );
  }
}
