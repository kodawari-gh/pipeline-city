/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
import { Container, Graphics } from 'pixi.js';
import { box, label, lgrad, mix } from '@/core/render/ink';
import type { Theme } from '@/core/render/theme';
import * as layout from '@/features/board/render/layout/layout';
import * as decor from '@/features/room/render/shell/casedecor';
import { fanHub } from './caseFanHub';
import { CASE_LOOK, caseInterior, kindNow } from './caseTones';
import type { CasePaint } from './casePaint';
import { motherboardTray } from './caseTray';
import { frontFans, rearWall, topFans } from './caseWalls';

export { bayArt } from './caseCage';
export { EdgeFan, edgeFan } from './caseEdgeFan';
export { caseGlass } from './caseGlass';
export { type FanMount, fanMounts, fanStubs, frontFanRects, hubHeaders } from './caseMounts';
export { radiatorBay, radiatorSpan, standoffs } from './caseMounts';
export { sataCablePath, sataLinkArt, sataPowerArt } from './caseSata';
export { CASE_LOOK } from './caseTones';

// The PC case: a thin low-contrast chassis around the board and the PSU, a quiet glass side, the top panel (brand, vents,
// status lights, the power button sits on it) and the SATA drive cage with the cables that serve it. Everything here is static
// (baked with the device layer); the lights and the drives are live (Live, props.ts).
// This file draws the chassis; the other parts sit in the `case*.ts` files beside it and are re-exported here.

/** The chassis behind the board: walls, top panel, cavity, PSU compartment, vents, feet. */
export function caseBack(T: Theme): Container {
  const root = new Container();
  const g = new Graphics();
  root.addChild(g);
  const kind = kindNow(),
    p: CasePaint = { g, T, ...caseInterior(T, kind) };
  chassis(p, kind);
  topPanel(p, kind);
  cavity(p);
  motherboardTray(p, kind);
  frontFans(p);
  rearWall(p);
  topFans(p);
  fanHub(root, p);
  panelLabels(root, T);
  return root;
}

/** The feet, the soft shadow and the body. */
function chassis({ g, T, wall, edge }: CasePaint, kind: decor.CaseKind): void {
  const c = layout.CASE;
  for (const fx of [c.x + 300, c.x + c.w - 700]) {
    box(g, fx, c.y + c.h - 30, 400, 130, 30, {
      fill: mix(wall, T.bg, 0.4),
      stroke: edge,
      lw: 6,
      sa: 0.7,
    });
  }
  const bc = decor.isCut(decor.CASE_CUTS[kind]) ? decor.CASE_CUTS[kind] : undefined; // (no kind has cut corners now: the body is a box with its radius)
  decor
    .outline(g, { x: c.x + 20, y: c.y + 34, w: c.w, h: c.h, radius: 110 }, bc)
    .fill({ color: '#000000', alpha: 0.3 });
  decor
    .outline(g, { ...c, radius: 110 }, bc)
    .fill(wall)
    .stroke({ width: 10, color: edge, alpha: 0.9 });
}

/** The top panel with its quiet row of vent slots. */
function topPanel({ g, T, cav, edge }: CasePaint, kind: decor.CaseKind): void {
  const p = layout.CASE_PANEL,
    look = CASE_LOOK[layout.LAYOUT_CASE] ?? CASE_LOOK[2];
  g.rect(p.x + 40, p.y + p.h - 4, p.w - 80, 8).fill({ color: edge, alpha: 0.7 });
  g.rect(p.x + 40, p.y + 8, p.w - 80, 5).fill({ color: '#ffffff', alpha: 0.06 });
  for (let k = 0; k < look.vents; k++) {
    box(g, -1900 + k * 70, p.y + 120, 26, 170, 13, { fill: cav, fa: 0.9 });
  }
  if (kind === 'gamer' || kind === 'show') {
    g.rect(p.x + 40, p.y + p.h - 12, p.w - 80, 5).fill({ color: T.mul, alpha: 0.5 });
  }
}

/** The cavity behind the glass, the PSU compartment and the intake slots in the floor. */
function cavity({ g, T, cav, edge }: CasePaint): void {
  const i = layout.CASE_IN;
  g.roundRect(i.x, i.y, i.w, i.h, 36)
    .fill(lgrad(mix(cav, '#ffffff', 0.07), mix(cav, '#000000', 0.3)))
    .stroke({ width: 6, color: edge, alpha: 0.8 });
  stampedRibs(g, i);
  const psuTop = layout.PSU.y - 200;
  g.rect(i.x + 8, psuTop, i.w - 16, i.y + i.h - psuTop - 8).fill({
    color: mix(cav, T.bg, 0.3),
    alpha: 0.5,
  });
  g.moveTo(i.x + 8, psuTop)
    .lineTo(i.x + i.w - 8, psuTop)
    .stroke({ width: 5, color: edge, alpha: 0.55 });
  for (let k = 0; k < 14 && -2400 + k * 190 < i.x + i.w - 400; k++) {
    box(g, -2400 + k * 190, i.y + i.h + 30, 110, 22, 11, { fill: cav, fa: 0.85 });
  }
}

/** The back panel's stamped ribs, and an inner shadow where the walls turn in (the cavity is a box, not a flat sheet). */
function stampedRibs(g: Graphics, i: layout.Rect): void {
  for (const rib of [
    { from: i.y + 300, width: 5, color: '#000000', alpha: 0.14 },
    { from: i.y + 304, width: 3, color: '#ffffff', alpha: 0.04 },
  ]) {
    for (let y = rib.from; y < i.y + i.h - 200; y += 380) {
      g.moveTo(i.x + 30, y).lineTo(i.x + i.w - 30, y);
    }
    g.stroke({ width: rib.width, color: rib.color, alpha: rib.alpha });
  }
  for (let k = 0; k < 7; k++) {
    box(g, i.x + 8 + k * 14, i.y + 8 + k * 14, i.w - 16 - k * 28, i.h - 16 - k * 28, 30, {
      stroke: '#000000',
      lw: 16,
      sa: 0.1 * (1 - k / 7),
    });
  }
}

/** The words over the status lights. */
function panelLabels(root: Container, T: Theme): void {
  const y = layout.CASE_PANEL.y + 340;
  for (const [t, x] of [
    ['DISK', layout.CASE_LEDS.disk],
    ['ON', layout.CASE_LEDS.on],
    ['OFF', layout.CASE_LEDS.off],
    ['ERR', layout.CASE_LEDS.err],
  ] as const) {
    root.addChild(label(t, x, y, 34, T.mute, { anchor: [0.5, 0.5], a: 0.85 }));
  }
  void layout.POWER_BTN;
  void layout.LAYOUT_TIER;
}
