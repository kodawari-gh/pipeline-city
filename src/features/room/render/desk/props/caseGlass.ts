/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
import { Container, Graphics } from 'pixi.js';
import { box, disc, mix } from '@/core/render/ink';
import type { Theme } from '@/core/render/theme';
import * as layout from '@/features/board/render/layout/layout';
import * as decor from '@/features/room/render/shell/casedecor';
import { caseInterior, edgeTone, kindNow, wallTone } from './caseTones';

// The glass side panel of the case, drawn over the board.

/** No glass on the OEM case: the side panel is off, four screw holes where it fixes. */
function sidePanelHoles(g: Graphics, edge: string): void {
  const gl = layout.CASE_GLASS;
  for (const y of [gl.y + 60, gl.y + gl.h - 60]) {
    for (const x of [gl.x + 80, gl.x + gl.w - 80]) {
      disc(g, x, y, 22, { fill: '#000000', fa: 0.35, stroke: edge, lw: 4, sa: 0.7 });
    }
  }
}

/** Glass side: a barely there sheen and a hairline edge, drawn over the board. */
export function caseGlass(T: Theme): Container {
  const root = new Container();
  const g = new Graphics();
  root.addChild(g);
  const kind = kindNow();
  if (kind === 'oem') {
    sidePanelHoles(g, caseInterior(T, kind).edge);
    return root;
  }
  // the glass starts east of the rear I/O plate (the plate sits in the rear wall's opening, not behind the glass)
  const gx = layout.BR.io.x + layout.BR.io.w + 60;
  // the glass is the window of the outside: the upper part on the matte case, the full smoked pane on the showcase
  const win = decor.caseWindow(kind),
    r =
      kind === 'matte' || kind === 'show'
        ? win
        : { ...layout.CASE_GLASS, x: gx, w: layout.CASE_GLASS.w - (gx - layout.CASE_GLASS.x) };
  if (kind === 'matte') {
    g.roundRect(win.x, win.y, win.w, win.h, 50).fill({ color: '#000000', alpha: 0.2 }); // the tint
  }
  sheen(g, r);
  box(g, r.x + 14, r.y + 14, r.w - 28, r.h - 28, 26, { stroke: '#ffffff', lw: 5, sa: 0.07 });
  cornerScrews(g, T, r);
  return root;
}

/** The slanted bands of reflected light across the pane. */
function sheen(g: Graphics, r: layout.Rect): void {
  for (const [from, to] of [
    [2600, 3300],
    [3700, 3860],
    [6900, 7500],
  ] as const) {
    if (to - 1500 < r.w - 200) {
      const x1 = Math.min(to, r.w + 1500 - 200);
      g.poly([
        r.x + from,
        r.y + 6,
        r.x + x1,
        r.y + 6,
        r.x + x1 - 1500,
        r.y + r.h - 6,
        r.x + from - 1500,
        r.y + r.h - 6,
      ]).fill({ color: '#ffffff', alpha: 0.024 });
    }
  }
}

function cornerScrews(g: Graphics, T: Theme, r: layout.Rect): void {
  for (const y of [r.y + 60, r.y + r.h - 60]) {
    for (const x of [r.x - 80, r.x + r.w + 80]) {
      disc(g, x, y, 24, { fill: mix(wallTone(T), T.bg, 0.4), stroke: edgeTone(T), lw: 4, sa: 0.7 });
      g.moveTo(x - 12, y)
        .lineTo(x + 12, y)
        .stroke({ width: 4, color: edgeTone(T), alpha: 0.7 });
    }
  }
}
