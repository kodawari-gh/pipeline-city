/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
import { Container, Graphics } from 'pixi.js';
import { box, disc, label, lgrad, mix } from '@/core/render/ink';
import type { Theme } from '@/core/render/theme';
import * as layout from '@/features/board/render/layout/layout';
import { driveScale } from '@/features/storage/render/drives';
import { SOCKET_TONE, caseInterior, kindNow } from './caseTones';
import type { CasePaint } from './casePaint';

// The drive cage along the front of the case: the rack and a recessed bay per SATA drive.

/** One bay of the cage. `k` is the drives' scale; a bay beyond the board's SATA ports is not `live`. */
interface Bay {
  c: layout.Rect;
  k: number;
  live: boolean;
}

/** The drive cage: a stamped metal rack along the front (perforated uprights), a recessed bay per slot with its rails and grommets, the connector hints and the labels. Cells beyond the board's SATA ports are locked (dim, no bracket). */
export function bayArt(T: Theme, nSata: number): Container {
  const root = new Container();
  const g = new Graphics();
  root.addChild(g);
  const p: CasePaint = { g, T, ...caseInterior(T, kindNow()) },
    k = driveScale();
  for (const b of cageRects()) {
    cageFrame(p, b);
  }
  root.addChild(label('DRIVE CAGE', layout.BAY.x + 52, layout.BAY.y + 44, 38, T.mute, { head: true, a: 0.9 }));
  for (const [i, c] of layout.BAY_CELLS.entries()) {
    const live = i < nSata;
    bayCell(p, { c, k, live });
    root.addChild(
      label(live ? `SATA${i}` : `SATA${i} · BIGGER BOARD`, c.x + 70 * k, c.y + 56 * k, 34, live ? T.mul : T.mute, {
        a: live ? 0.9 : 0.5,
      }),
    );
  }
  return root;
}

/** The main cage (`BAY`) and the basement's under the shroud, round its cells. */
function cageRects(): layout.Rect[] {
  const low = layout.BAY_CELLS.slice(0, layout.BASE_BAYS),
    [first] = low;
  if (!first) {
    return [layout.BAY];
  }
  const h = (low.length - 1) * layout.CELL_PITCH + layout.CELL_H + 190;
  return [layout.BAY, { x: layout.BAY.x, y: first.y - 110, w: layout.BAY.w, h }];
}

function cageFrame({ g, T, wall, cav, edge }: CasePaint, b: layout.Rect): void {
  const metal = mix(wall, T.bg, 0.15);
  box(g, b.x + 12, b.y + 22, b.w, b.h, 24, { fill: '#000000', fa: 0.3 });
  g.roundRect(b.x, b.y, b.w, b.h, 24)
    .fill(lgrad(mix(metal, '#ffffff', 0.1), mix(metal, '#000000', 0.25), { to: [1, 1] }))
    .stroke({ width: 6, color: edge, alpha: 0.7 });
  g.moveTo(b.x + 40, b.y + 8)
    .lineTo(b.x + b.w - 40, b.y + 8)
    .stroke({ width: 5, color: '#ffffff', alpha: 0.1, cap: 'round' });
  // the uprights: a strip down each side, punched with a column of slots
  for (const ux of [b.x + 12, b.x + b.w - 40]) {
    box(g, ux, b.y + 20, 28, b.h - 40, 8, {
      fill: mix(metal, '#000000', 0.2),
      stroke: edge,
      lw: 3,
      sa: 0.5,
    });
    for (let y = b.y + 60; y < b.y + b.h - 50; y += 64) {
      g.roundRect(ux + 8, y, 12, 30, 6);
    }
  }
  g.fill({ color: cav, alpha: 0.9 });
}

function bayCell(p: CasePaint, bay: Bay): void {
  const { g, cav, edge } = p,
    { c, k, live } = bay;
  // the recess: a dark bay with its top shadowed and its lower lip lit
  box(g, c.x, c.y, c.w, c.h, 10, {
    fill: mix(cav, '#000000', 0.3),
    fa: live ? 0.9 : 0.6,
    stroke: edge,
    lw: 4,
    sa: live ? 0.55 : 0.25,
  });
  g.rect(c.x + 6, c.y + 6, c.w - 12, 30).fill({ color: '#000000', alpha: live ? 0.28 : 0.16 });
  g.moveTo(c.x + 14, c.y + c.h - 4)
    .lineTo(c.x + c.w - 14, c.y + c.h - 4)
    .stroke({ width: 4, color: '#ffffff', alpha: 0.06 });
  guideRails(p, bay);
  // a live bay shows its corners (the drop target); a locked one stays plain
  if (live) {
    corners(p, c);
  }
  // empty-connector hint (the drive's connectors mate here)
  box(g, c.x - 4 * k, c.y + 112 * k, 52 * k, 46 * k, 6, {
    stroke: edge,
    lw: 3,
    sa: live ? 0.6 : 0.25,
  });
  box(g, c.x - 4 * k, c.y + 300 * k, 52 * k, 118 * k, 6, {
    stroke: edge,
    lw: 3,
    sa: live ? 0.6 : 0.25,
  });
}

/** The guide rails the drive slides along (a lit top edge on each) and a rubber grommet at the end of each. */
function guideRails({ g, edge }: CasePaint, { c, k, live }: Bay): void {
  const w = c.w - 60 * k;
  for (const ry of [c.y + 10, c.y + c.h - 18]) {
    g.rect(c.x + 40 * k, ry, w, 8).fill({ color: edge, alpha: live ? 0.7 : 0.3 });
    g.rect(c.x + 40 * k, ry, w, 2).fill({ color: '#ffffff', alpha: 0.35 * (live ? 1 : 0.5) });
    disc(g, c.x + 40 * k + w - 18, ry + 4, 9, { fill: SOCKET_TONE, stroke: edge, lw: 2, sa: 0.7 });
  }
}

function corners({ g, T }: CasePaint, c: layout.Rect): void {
  const L = 70,
    ins = 8;
  for (const [by, sy] of [
    [c.y + ins, 1],
    [c.y + c.h - ins, -1],
  ] as const) {
    for (const [bx, sx] of [
      [c.x + ins, 1],
      [c.x + c.w - ins, -1],
    ] as const) {
      g.moveTo(bx + sx * L, by)
        .lineTo(bx, by)
        .lineTo(bx, by + sy * L);
    }
  }
  g.stroke({ width: 6, color: T.mul, alpha: 0.6, join: 'round', cap: 'round' });
}
