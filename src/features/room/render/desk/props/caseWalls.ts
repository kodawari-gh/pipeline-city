/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
import type { Graphics } from 'pixi.js';
import { box, disc, mix } from '@/core/render/ink';
import { geoOf } from '@/features/board/render/layout/boardlayout';
import * as layout from '@/features/board/render/layout/layout';
import { acInlet } from '@/features/board/render/layout/ports';
import { edgeFan } from './caseEdgeFan';
import { frontFanRects } from './caseMounts';
import type { CasePaint } from './casePaint';

// The walls of the case and the fans on them: the front panel, the rear wall and the top fans.

function wallFan({ g, T, wall, edge }: CasePaint, r: layout.Rect, vertical: boolean): void {
  edgeFan(g, r, { T, vertical, wall, edge });
}

/**
 * The front intake fans, seen edge-on (the side panel looks along the board, so a front fan is a thin vertical module: its frame, the
 * ring of blade tips and a light strip), in front of the drive cage, and the perforated front panel beyond them.
 */
export function frontFans(p: CasePaint): void {
  const { g, wall, cav, edge } = p;
  const gl = layout.CASE_GLASS,
    east = gl.x + gl.w;
  // front panel: a perforated wall along the east side of the glass
  const fp = { x: east - 170, y: gl.y + 60, w: 130, h: gl.h - 120 };
  box(g, fp.x, fp.y, fp.w, fp.h, 50, { fill: mix(cav, wall, 0.15), stroke: edge, lw: 5, sa: 0.5 });
  for (let yy = fp.y + 60; yy < fp.y + fp.h - 40; yy += 70) {
    for (let xx = fp.x + 60; xx < fp.x + fp.w - 40; xx += 70) {
      g.circle(xx, yy, 14);
    }
  }
  g.fill({ color: cav, alpha: 0.95 });
  for (const r of frontFanRects()) {
    wallFan(p, r, true);
  }
}

/** The top fans (as many as the case takes), under the top panel and clear of the 8-pin cable's run above the board. */
export function topFans(p: CasePaint): void {
  const [f0] = layout.TOP_FANS,
    f1 = layout.TOP_FANS.at(-1);
  if (!f0 || !f1) {
    return;
  }
  // the mounting rail the fans hang from
  p.g.rect(f0.x - 80, f0.y - 22, f1.x + f1.w - f0.x + 160, 14).fill({ color: p.edge, alpha: 0.55 });
  for (const f of layout.TOP_FANS) {
    wallFan(p, f, false);
  }
}

/** An opening in the rear wall: the cavity seen through, a soft rim. */
function opening(g: Graphics, r: layout.Rect, { cav, edge }: CasePaint): void {
  box(g, r.x, r.y, r.w, r.h, 20 + (r.x === layout.CASE.x + 14 ? 2 : 0), {
    fill: cav,
    stroke: edge,
    lw: 4,
    sa: 0.5,
  });
}

/**
 * The rear wall (the slab at the west edge, seen edge-on): the opening the board's I/O plate sits in, an opening with a slot cover
 * for every expansion slot the case has, and the rear exhaust fan above them.
 */
export function rearWall(p: CasePaint): void {
  const { g, T, edge } = p;
  const x = layout.CASE.x + 14,
    w = layout.WALL_T - 28,
    { io, pcie } = geoOf(layout.LAYOUT_CASE);
  // the I/O opening: the plate (drawn with the board) fills it
  opening(g, { x, y: io.y - 80, w, h: io.h + 150 }, p);
  // the expansion slots: an opening each, closed by a slot cover with vents and a screw (a card's bracket replaces it)
  for (const r of pcie) {
    slotCover(p, { x, y: r.y + 30 - 82, w, h: 164 }); // centred on the slot, as a card's bracket is (`nicY`)
  }
  // the PSU's own exhaust: an opening with the fan's frame (its blades are the PSU's live part, devices.ts), above the mains inlet
  const psu = layout.PSU_REAR_FAN;
  if (psu) {
    opening(g, { x: x - 4, y: psu.y - 24, w: w + 8, h: psu.h + 48 }, p);
    wallFan(p, psu, true);
  }
  // the PSU's mains inlet, at the PSU's end of the wall
  acInlet(g, T, { at: layout.PC_POWER, wallX: layout.CASE.x, wallW: layout.WALL_T });
  // the rear exhaust above the I/O opening: a fan, or on the Mini (no room for one) a perforated grille
  const rear = layout.REAR_FAN;
  box(g, x - 4, rear.y - 24, w + 8, rear.h + 48, 20, { fill: p.cav, stroke: edge, lw: 4, sa: 0.5 });
  if (layout.REAR_FAN_FITTED) {
    wallFan(p, rear, true);
  } else {
    grille(p, rear);
  }
}

/** `r` is the slot's whole opening. */
function slotCover({ g, T, wall, cav, edge }: CasePaint, { x, y, w, h }: layout.Rect): void {
  box(g, x, y, w, h, 14, { fill: cav, stroke: edge, lw: 3, sa: 0.5 });
  box(g, x + 16, y + 14, w - 32, 136, 8, {
    fill: mix(wall, T.bg, 0.35),
    stroke: edge,
    lw: 3,
    sa: 0.7,
  });
  for (let k = 0; k < 4; k++) {
    g.rect(x + 40, y + 34 + k * 26, w - 80, 8);
  }
  g.fill({ color: cav, alpha: 0.9 });
  disc(g, x + w / 2, y + 134, 9, { fill: mix(wall, T.bg, 0.5), stroke: edge, lw: 2, sa: 0.7 });
}

function grille({ g, T, wall, cav, edge }: CasePaint, r: layout.Rect): void {
  box(g, r.x, r.y, r.w, r.h, 26, { fill: mix(wall, T.bg, 0.35), stroke: edge, lw: 5, sa: 0.8 });
  for (let row = 0, y = r.y + 44; y < r.y + r.h - 30; row++, y += 38) {
    for (let col = 0; col < 3 - (row % 2); col++) {
      g.circle(r.x + r.w / 2 + (col - (1 - (row % 2) * 0.5)) * 42, y, 13);
    }
  }
  g.fill({ color: cav, alpha: 0.95 });
  for (const sy of [r.y + 18, r.y + r.h - 18]) {
    for (const sx of [r.x + 20, r.x + r.w - 20]) {
      disc(g, sx, sy, 6, { fill: mix(wall, T.bg, 0.5), stroke: edge, lw: 2, sa: 0.7 });
    }
  }
}
