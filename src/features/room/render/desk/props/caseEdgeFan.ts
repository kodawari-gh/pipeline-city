/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
import { Container, Graphics } from 'pixi.js';
import { box, disc, mix } from '@/core/render/ink';
import type { Theme } from '@/core/render/theme';
import type * as layout from '@/features/board/render/layout/layout';
import { kindNow } from './caseTones';

// A fan seen edge-on (the glass looks along the board): its static frame, and the live blades and light strips.

export interface EdgeFanLook {
  T: Theme;
  /** The long side runs along y (front and rear fans); else along x. */
  vertical: boolean;
  wall: string;
  edge: string;
}

/** The static part of an edge-on fan: the frame, the hub line and four corner screws. The blades and the light strips are the live `EdgeFan` on top. */
export function edgeFan(g: Graphics, r: layout.Rect, { T, vertical, wall, edge }: EdgeFanLook): void {
  const { x, y, w, h } = r;
  box(g, x + 14, y + 20, w, h, 40, { fill: '#000000', fa: 0.3 });
  box(g, x, y, w, h, 40, { fill: mix(wall, T.bg, 0.35), stroke: edge, lw: 6, sa: 0.8 });
  if (vertical) {
    g.moveTo(x + w / 2, y + 60).lineTo(x + w / 2, y + h - 60);
  } else {
    g.moveTo(x + 60, y + h / 2).lineTo(x + w - 60, y + h / 2);
  }
  g.stroke({ width: 18, color: T.line, alpha: 0.6, cap: 'round' });
  const cx = [x + 36, x + w - 36],
    cy = [y + 40, y + h - 40];
  for (const sy of vertical ? cy : [y + 36, y + h - 36]) {
    for (const sx of vertical ? cx : [x + 40, x + w - 40]) {
      disc(g, sx, sy, 12, { fill: mix(wall, T.bg, 0.5), stroke: edge, lw: 3, sa: 0.7 });
    }
  }
}

/** The lights of the gaming case, one per fan. */
const RGB = ['#ff4d6d', '#ffb84d', '#7dff4d', '#4dd2ff', '#6a4dff', '#ff4dd2'];

/** Blade spacing of an edge-on fan (the pattern repeats this far along its long side). */
const BLADE = 56;

/**
 * The live part of a case fan seen edge-on: the blade tips slide along its long side while it spins (a still fan shows them at rest),
 * and the light strips along both long edges brighten with its speed. Redrawn only while something changes.
 */
export class EdgeFan extends Container {
  private readonly g = new Graphics();
  private phase = 0;
  private key = '';
  constructor(
    private readonly r: layout.Rect,
    private readonly T: Theme,
  ) {
    super();
    this.addChild(this.g);
    this.draw(0);
  }
  private get vertical(): boolean {
    return this.r.h > this.r.w;
  }
  /** How far the blades have slid along the fan (0 up to one blade spacing). */
  get offset(): number {
    return this.phase;
  }
  /** Put the blades back where they were (a rebuilt view keeps its fans' motion). */
  set offset(v: number) {
    this.phase = ((v % BLADE) + BLADE) % BLADE;
    this.draw(0);
  }
  /** Advance by `d` blade-lengths per frame's worth of spin and set the light level (0 = off, 1 = full). */
  spin(d: number, level: number): void {
    this.phase = (this.phase + d * BLADE) % BLADE;
    if (d === 0 && level.toFixed(2) === this.key) {
      return;
    }
    this.draw(level);
  }
  private draw(level: number): void {
    this.key = level.toFixed(2);
    this.g.clear();
    const pad = Math.min(60, (this.vertical ? this.r.h : this.r.w) * 0.14); // the end margin: a short slab (a heatsink's fan) keeps blades and rails, they do not vanish
    this.drawBlades(pad, level);
    this.drawStrips(pad + 10, level);
  }
  private drawBlades(pad: number, level: number): void {
    const { x, y, w, h } = this.r,
      { g, T, vertical } = this,
      L = vertical ? h : w,
      S = vertical ? w : h,
      m = Math.min(70, S * 0.26);
    for (let t = pad + 30 - BLADE + this.phase; t < L - pad - 10; t += BLADE) {
      if (t < pad) {
        continue;
      }
      if (vertical) {
        g.moveTo(x + m, y + t + 22).lineTo(x + w - m, y + t - 22);
      } else {
        g.moveTo(x + t + 22, y + m).lineTo(x + t - 22, y + h - m);
      }
    }
    g.stroke({ width: 10, color: T.mute, alpha: 0.22 + 0.18 * level, cap: 'round' });
  }
  /** The light strips: none on the plain cases, a colour per fan on the gaming case, the accent on the showcase. */
  private drawStrips(e: number, level: number): void {
    const { x, y, w, h } = this.r,
      { g, T } = this;
    if (this.vertical) {
      g.rect(x + 20, y + e, 8, h - 2 * e).rect(x + w - 28, y + e, 8, h - 2 * e);
    } else {
      g.rect(x + e, y + 20, w - 2 * e, 8).rect(x + e, y + h - 28, w - 2 * e, 8);
    }
    const kind = kindNow();
    if (kind === 'oem' || kind === 'matte') {
      return;
    }
    const lit = RGB[Math.abs(Math.round(x / 7 + y / 11)) % RGB.length];
    g.fill({ color: kind === 'gamer' ? (lit ?? T.alu) : T.alu, alpha: 0.16 + 0.6 * level });
  }
}
