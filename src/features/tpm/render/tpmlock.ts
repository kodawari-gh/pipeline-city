/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
// The padlocks of a module of the board's secure modules (`tpmview.ts`): the one on the lid and the one of the range guard, in the die.
import { box } from '@/core/render/ink';
import type { Theme } from '@/core/render/theme';
import type { ModuleView } from './tpmbuild';
import { tpmGlyphArea } from './tpmgeom';
import { guardGeom } from './tpmgeomengines';
import * as tpmlayout from './tpmlayout';
import { padlock } from './tpmpen';
import type { TpmShow } from './tpmshow';

/** The padlock on the lid: closed (and red) while protected mode is on, open and dim when it is not. */
export function lockBadge(T: Theme, m: ModuleView, show: TpmShow | null): void {
  const locked = Boolean(show?.range);
  if (m.locked === locked) {
    return;
  }
  m.locked = locked;
  const b = m.geo.band,
    g = m.badge;
  g.clear();
  if (m.bare) {
    // the LED's light: a red glow round its lens and the hot core, nothing while it is off
    if (!locked) {
      return;
    }
    const { x, y } = tpmlayout.tpmLed(m.geo);
    g.circle(x, y, 20).fill({ color: T.bad, alpha: 0.22 }).circle(x, y, 12).fill({ color: T.bad, alpha: 0.5 });
    g.roundRect(x - 6, y - 10, 12, 20, 4).fill({ color: '#ffd9d0', alpha: 0.95 });
    return;
  }
  box(g, b.x + b.w - 62, b.y + b.h / 2 - 24, 44, 52, 5, { fill: '#0b101c' });
  padlock(
    g,
    { cx: b.x + b.w - 40, cy: b.y + b.h / 2 + 4, s: 30 },
    { closed: locked, color: locked ? T.bad : T.mute, fill: '#0b101c' },
  );
}

/** The padlock of the range guard, in the die: closed over the window while protected mode is on. */
export function drawGuardLock(T: Theme, m: ModuleView, show: TpmShow | null): void {
  const g = m.dyn;
  g.clear();
  const guard = m.geo.plan.blocks.find((b) => b.kind === 'guard'),
    a = guard && tpmGlyphArea(guard);
  if (!guard || !a) {
    return;
  }
  const q = guardGeom(a),
    locked = Boolean(show?.range);
  g.circle(q.lock.cx, q.lock.cy, q.lock.s * 0.7).fill({ color: T.die, alpha: 0.9 });
  padlock(g, q.lock, { closed: locked, color: locked ? T.bad : T.mute, fill: T.die });
}
