/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
import { Container, Graphics } from 'pixi.js';
import * as layout from './layout/layout';
import { brandLockup } from '../../room/render/shell/casedecor';
import { box, disc, label, mix } from '@/core/render/ink';
import type * as devices from './devices';
import type { Theme } from '@/core/render/theme';

// The monitor (west of the board, 16:9), drawn at its design size (3300 x 1995, the screen inset by 90 / 80).

const SCREEN_BG = '#050a0c';
const M = { x: 0, y: 0, w: 3300, h: 1995 };
const CX = M.x + M.w / 2,
  BY = M.y + M.h;

interface Shell {
  shell: string;
  hi: string;
  lo: string;
}

/** The stand: a flat oval base on a rubber strip, a neck that fans out to a hinge under the bezel (lit on the left, shaded on the right). */
function stand(g: Graphics, T: Theme, c: Shell): void {
  const cx = CX,
    by = BY;
  box(g, cx - 780, by + 345, 1560, 90, 45, { fill: '#000000', fa: 0.22 });
  box(g, cx - 800, by + 318, 1600, 82, 41, { fill: c.shell, stroke: T.line, lw: 5 });
  box(g, cx - 780, by + 322, 1560, 34, 17, { fill: c.hi, fa: 0.55 });
  g.rect(cx - 740, by + 388, 1480, 12).fill({ color: '#000000', alpha: 0.45 });
  g.poly([cx - 130, by, cx + 130, by, cx + 250, by + 322, cx - 250, by + 322])
    .fill({ color: c.shell })
    .stroke({ width: 4, color: T.line, alpha: 0.8 });
  g.poly([cx - 130, by, cx - 10, by, cx - 20, by + 322, cx - 250, by + 322]).fill({ color: c.hi, alpha: 0.55 });
  g.poly([cx + 60, by, cx + 130, by, cx + 250, by + 322, cx + 130, by + 322]).fill({ color: '#000000', alpha: 0.25 });
  box(g, cx - 210, by - 22, 420, 74, 34, { fill: c.lo, stroke: T.line, lw: 4 });
}

/** The body: a soft shadow on the wall, the shell (a lit rim along the top, a darker chin), the glass set deep in a black border. */
function body(g: Graphics, T: Theme, c: Shell): void {
  const m = M;
  box(g, m.x + 14, m.y + 26, m.w, m.h, 80, { fill: '#000000', fa: 0.26 });
  box(g, m.x, m.y, m.w, m.h, 80, { fill: c.shell, stroke: T.line, lw: 7 });
  box(g, m.x + 8, m.y + 8, m.w - 16, m.h * 0.46, 72, { fill: c.hi, fa: 0.4 });
  box(g, m.x + 8, m.y + m.h * 0.72, m.w - 16, m.h * 0.28 - 8, 72, { fill: '#000000', fa: 0.18 });
  g.roundRect(m.x + 4, m.y + 4, m.w - 8, m.h - 8, 76).stroke({ width: 5, color: '#ffffff', alpha: 0.12 });
}

/** The black border and the screen, lit faintly when on. */
function screen(g: Graphics, T: Theme, view: { s: layout.Rect; on: boolean }): void {
  const { s, on } = view;
  box(g, s.x - 26, s.y - 26, s.w + 52, s.h + 52, 38, { fill: '#020406' });
  g.roundRect(s.x - 26, s.y - 26, s.w + 52, s.h + 52, 38).stroke({ width: 4, color: '#000000', alpha: 0.6 });
  box(g, s.x, s.y, s.w, s.h, 14, { fill: SCREEN_BG });
  if (on) {
    g.roundRect(s.x, s.y, s.w, s.h, 14).stroke({ width: 10, color: T.st, alpha: 0.08 });
  }
}

/** Scanlines and glass: a sheen across, a lit line along the top edge, the corners darker. */
function glass(g: Graphics, T: Theme, view: { s: layout.Rect; on: boolean }): void {
  const { s, on } = view;
  for (let y = s.y + 8; y < s.y + s.h; y += 10) {
    g.moveTo(s.x, y).lineTo(s.x + s.w, y);
  }
  g.stroke({ width: 3, color: on ? T.st : '#ffffff', alpha: on ? 0.035 : 0.02 });
  g.poly([s.x + 20, s.y + s.h - 20, s.x + 700, s.y + 20, s.x + 1120, s.y + 20, s.x + 440, s.y + s.h - 20]).fill({
    color: '#ffffff',
    alpha: 0.03,
  });
  g.poly([s.x + 1300, s.y + s.h - 20, s.x + 1700, s.y + 20, s.x + 1820, s.y + 20, s.x + 1420, s.y + s.h - 20]).fill({
    color: '#ffffff',
    alpha: 0.018,
  });
  g.rect(s.x + 30, s.y + 4, s.w - 60, 6).fill({ color: '#ffffff', alpha: 0.07 });
  for (const [qx, qy] of [
    [s.x, s.y],
    [s.x + s.w - 160, s.y],
    [s.x, s.y + s.h - 160],
    [s.x + s.w - 160, s.y + s.h - 160],
  ] as const) {
    g.rect(qx, qy, 160, 160).fill({ color: '#000000', alpha: 0.05 });
  }
}

/** The chin: the maker's lockup (`core/render/brands`, as on the 3D monitor), the power lamp and the touch buttons. */
function chin(art: { g: Graphics; labels: Container; T: Theme }, s: layout.Rect, on: boolean): void {
  const { g, labels, T } = art,
    m = M;
  const cy = s.y + s.h + 26 + (m.y + m.h - (s.y + s.h + 26)) / 2;
  brandLockup(labels, 'hikari', { x: CX, y: cy, h: 48, ink: T.mute });
  for (let k = 0; k < 4; k++) {
    disc(g, m.x + m.w - 520 + k * 62, cy, 7, { fill: T.mute, fa: 0.35 });
  }
  disc(g, m.x + m.w - 220, cy, 26, { fill: '#000000', fa: 0.4 });
  disc(g, m.x + m.w - 220, cy, 14, { fill: on ? T.st : T.mute, fa: on ? 1 : 0.4 });
  if (on) {
    disc(g, m.x + m.w - 220, cy, 34, { fill: T.st, fa: 0.12 });
  }
}

/** `gfx`: the graphics display (`display1`): a bluer shell, an accent line under the glass and its own name; the CLI monitor is the plain one. */
export function monitorArt(T: Theme, on: boolean, gfx = false): devices.Part {
  const root = new Container(),
    labels = new Container();
  const g = new Graphics();
  root.addChild(g);
  // drawn at its design size and scaled up into place
  root.position.set(layout.MONITOR.x, layout.MONITOR.y);
  root.scale.set(layout.MONITOR_K);
  const s = { x: 90, y: 80, w: layout.SCREEN_D.w, h: layout.SCREEN_D.h };
  const shell = gfx ? '#141c30' : '#171d2b',
    colours: Shell = { shell, hi: mix(shell, '#ffffff', 0.1), lo: mix(shell, '#000000', 0.35) };
  stand(g, T, colours);
  body(g, T, colours);
  screen(g, T, { s, on });
  glass(g, T, { s, on });
  if (gfx) {
    g.rect(s.x + 120, s.y + s.h + 38, s.w - 240, 8).fill({ color: T.alu, alpha: on ? 0.55 : 0.25 });
  }
  chin({ g, labels, T }, s, on);
  // no sockets: the monitor's video cable and its mains cord are built in and come out from behind it
  labels.addChild(label(gfx ? 'GRAPHICS MONITOR' : 'CLI MONITOR', M.x + 20, M.y - 40, 56, T.ink, { a: 0.8 }));
  root.addChild(labels);
  return { root };
}
