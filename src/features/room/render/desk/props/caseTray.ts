/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
import { box, disc, lgrad, mix } from '@/core/render/ink';
import * as layout from '@/features/board/render/layout/layout';
import * as decor from '@/features/room/render/shell/casedecor';
import { standoffs } from './caseMounts';
import type { CasePaint } from './casePaint';

// The motherboard tray: a plate a little bigger than the board it carries, perforated, with a brass standoff at every mounting hole of
// every form factor the case takes (the installed board's holes sit over its own: they line up by construction), cable cut-outs and the
// cable duct beside the board.

export function motherboardTray(p: CasePaint, kind: decor.CaseKind): void {
  const BD = layout.CASE_BD,
    x0 = Math.max(BD.x - 110, layout.CASE_IN.x + 12),
    tr = { x: x0, y: BD.y - 110, w: BD.x + BD.w + 110 - x0, h: BD.h + 220 };
  trayPlate(p, tr);
  trayPunches(p, tr, kind);
  cableCutouts(p, kind);
  for (const [x, y] of standoffs()) {
    standoff(p, x, y);
  }
  cableDuct(p);
}

function trayPlate({ g, wall, cav, edge }: CasePaint, tr: layout.Rect): void {
  const tone = mix(cav, wall, 0.32);
  box(g, tr.x + 14, tr.y + 24, tr.w, tr.h, 120, { fill: '#000000', fa: 0.28 }); // the tray stands off the back panel
  g.roundRect(tr.x, tr.y, tr.w, tr.h, 120)
    .fill(lgrad(mix(tone, '#ffffff', 0.08), mix(tone, '#000000', 0.18)))
    .stroke({ width: 6, color: edge, alpha: 0.55 });
  g.moveTo(tr.x + 110, tr.y + 8)
    .lineTo(tr.x + tr.w - 110, tr.y + 8)
    .stroke({ width: 5, color: '#ffffff', alpha: 0.1, cap: 'round' });
}

/** The punched rows: round holes, a honeycomb in the showcase. */
function trayPunches({ g, cav }: CasePaint, tr: layout.Rect, kind: decor.CaseKind): void {
  if (kind === 'show') {
    decor.hexes(g, { x: tr.x + 60, y: tr.y + 50, w: tr.w - 120, h: 150 }, { s: 34, gap: 8 });
    decor.hexes(g, { x: tr.x + 60, y: tr.y + tr.h - 200, w: tr.w - 120, h: 150 }, { s: 34, gap: 8 });
  } else {
    for (const [from, to] of [
      [tr.y + 60, tr.y + 190],
      [tr.y + tr.h - 190, tr.y + tr.h - 50],
    ] as const) {
      for (let x = tr.x + 90; x < tr.x + tr.w - 60; x += 90) {
        for (let y = from; y < to; y += 80) {
          g.circle(x, y, 14);
        }
      }
    }
  }
  g.fill({ color: cav, alpha: 0.9 });
}

/** The cable cut-outs beside the 24-pin and over the 8-pin (the cables come through them): slanted in the gaming case, rimmed in rubber in the matte one. */
function cableCutouts({ g, cav, edge }: CasePaint, kind: decor.CaseKind): void {
  const gx = layout.CASE_BD.x + layout.CASE_BD.w;
  if (kind === 'gamer') {
    g.poly([gx + 80, -1750, gx + 90, -1750, gx + 30, -250, gx + 20, -250])
      .fill(cav)
      .stroke({ width: 4, color: edge, alpha: 0.6 });
  } else {
    box(g, gx + 20, -1750, 70, 1500, 35, { fill: cav, stroke: edge, lw: 4, sa: 0.6 });
  }
  if (kind === 'matte') {
    box(g, gx + 12, -1758, 86, 1516, 42, { stroke: '#000000', lw: 10, sa: 0.75 });
  }
}

/** A brass standoff on the tray: a hex collar with a threaded bore (the board's screw goes into it). */
function standoff({ g, T, wall, edge }: CasePaint, x: number, y: number): void {
  disc(g, x, y, 44, { fill: '#000000', fa: 0.3 });
  const brass = mix(T.pin, wall, 0.25);
  disc(g, x, y, 36, { fill: brass, stroke: edge, lw: 4, sa: 0.8 });
  const hex: number[] = [];
  for (let k = 0; k < 6; k++) {
    hex.push(x + Math.cos(k * 1.047) * 22, y + Math.sin(k * 1.047) * 22);
  }
  g.poly(hex).stroke({ width: 3, color: edge, alpha: 0.7 });
  disc(g, x, y, 9, { fill: mix(wall, '#000000', 0.6) });
}

/**
 * The cable duct beside the board: a channel up the gutter from the PSU's sockets to the top edge, a lane for the PSU leads (visual only: a plate
 * of the tray's tone, a rail down each side) with a clip base at every height the leads are tied (`gutterTieYs`: the ties are drawn over the leads).
 * Its top turns west as a gutter along the top of the case where the 8-pin lead runs.
 */
function cableDuct(p: CasePaint): void {
  const { g, wall, cav, edge } = p;
  const xs = [...layout.PSU_PORTS.pcie, layout.PSU_PORTS.atx, layout.PSU_PORTS.cpu],
    x0 = Math.min(...xs) - 150,
    x1 = Math.max(...xs) + 150,
    y0 = layout.GEO.bd.y - 250,
    y1 = layout.PORT_Y - 30;
  const tone = mix(cav, wall, 0.22);
  box(g, x0 + 10, y0 + 16, x1 - x0, y1 - y0, 40, { fill: '#000000', fa: 0.26 });
  box(g, x0, y0, x1 - x0, y1 - y0, 40, { fill: tone, stroke: edge, lw: 5, sa: 0.6 });
  for (const rx of [x0 + 26, x1 - 38]) {
    g.rect(rx, y0 + 40, 12, y1 - y0 - 80).fill({ color: edge, alpha: 0.5 });
  }
  // the clip bases: a plate across the duct with its screws, under each tie
  for (const y of layout.gutterTieYs()) {
    if (y >= y0 + 200 && y <= y1 - 300) {
      clipBase(p, { x: x0 + 20, y: y - 34, w: x1 - x0 - 40, h: 68 }, tone);
    }
  }
}

function clipBase({ g, T, wall, edge }: CasePaint, r: layout.Rect, tone: string): void {
  box(g, r.x, r.y, r.w, r.h, 14, {
    fill: mix(tone, '#000000', 0.25),
    stroke: edge,
    lw: 4,
    sa: 0.7,
  });
  for (const sx of [r.x + 40, r.x + r.w - 40]) {
    disc(g, sx, r.y + 34, 14, { fill: mix(wall, T.bg, 0.5), stroke: edge, lw: 3, sa: 0.7 });
  }
}
