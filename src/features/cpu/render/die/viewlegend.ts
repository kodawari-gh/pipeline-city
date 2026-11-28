// The colour key under the die (see dieview.ts): what each colour of chip, packet and lit wire means.

import * as pixi from 'pixi.js';
import type { CpuPlan, Pt } from '../core/cpuplan';
import { CLASS_LABEL } from './viewvalues';
import { MONO } from '@/core/render/ink';
import type { Theme } from '@/core/render/theme';

function keyText(text: string, style: pixi.TextStyleOptions, [x, y]: Pt): pixi.Text {
  const t = new pixi.Text({ text, style, resolution: 2 });
  t.anchor.set(0, 0.5);
  t.position.set(x, y);
  return t;
}

export function clearLegend(legend: pixi.Container): void {
  for (const c of legend.removeChildren()) {
    c.destroy({ children: true });
  }
}

export function buildLegend(legend: pixi.Container, T: Theme, plan: CpuPlan): void {
  const g = new pixi.Graphics();
  legend.addChild(g);
  let x = plan.die.x + 40;
  const y = plan.die.y + plan.die.h + 62;
  for (const [cls, name] of CLASS_LABEL) {
    g.roundRect(x, y - 9, 18, 18, 5).fill(T[cls]);
    legend.addChild(keyText(name, { fontFamily: MONO, fontSize: 18, fontWeight: '700', fill: T.mute }, [x + 28, y]));
    x += 28 + name.length * 11.5 + 30;
  }
  const note = keyText(
    'THE COLOUR OF AN INSTRUCTION FOLLOWS IT THROUGH THE CHIP',
    { fontFamily: MONO, fontSize: 16, fill: T.mute },
    [x + 20, y],
  );
  note.alpha = 0.7;
  legend.addChild(note);
}
