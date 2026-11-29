// The moving parts of a floorplan view, shared by the CPU die (dieview.ts) and the GPU card (render/gpu): pulses that run along the wires,
// packets and the trail they leave, and the pooled texts of cell arrays. Pixi drawing only; what moves and when is the caller's.

/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
import * as pixi from 'pixi.js';
import { MONO, mix } from '@/core/render/ink';
import { offsetPts, LANE_GAP } from './dieart';
import { pointAt } from './diemotion';
import type { Pt, Rect } from '../core/cpuplan';

/** How long a wire stays lit behind a packet (ms). */
const TRAIL_MS = 1500;

/** A packet of data running along a link. */
export interface Packet {
  lines: Pt[][];
  len: number;
  t0: number;
  dur: number;
  color: string;
}
/** A wire lit by a packet that has gone along it. */
export interface Trail {
  lines: Pt[][];
  t0: number;
  color: string;
}
/** A pulse running along the wires for one instruction: where it was last drawn and its short tail. */
export interface Dot {
  px: number;
  py: number;
  hist: Pt[];
  lastHost: string;
  env: number;
}

const lengthOf = (pts: Pt[]): number => {
  let sum = 0,
    [prev] = pts;
  for (const p of pts) {
    sum += prev ? Math.hypot(p[0] - prev[0], p[1] - prev[1]) : 0;
    prev = p;
  }
  return sum;
};

/** A smooth step from 0 to 1. */
const ease = (v: number): number => {
  const t = Math.max(0, Math.min(1, v));
  return t * t * (3 - 2 * t);
};

/** How a packet goes: against the wire's direction or not, when it starts, how long it takes (ms) and its colour. */
export interface PacketRun {
  reverse: boolean;
  t0: number;
  dur: number;
  color: string;
}

/** A packet on a wire (and the trail it will leave, lit from 0.6 of its way on) starting at `t0` ms. */
export function packetOn(
  link: { id: string; pts: Pt[]; lanes: number },
  { reverse, t0, dur, color }: PacketRun,
): { packet: Packet; trail: Trail } {
  const pts = reverse ? link.pts.toReversed() : link.pts;
  const bundle = (p: Pt[]) =>
    Array.from({ length: link.lanes }, (_, k) => offsetPts(p, (k - (link.lanes - 1) / 2) * LANE_GAP));
  return {
    packet: { lines: bundle(pts), len: lengthOf(pts), t0, dur, color },
    trail: { lines: bundle(link.pts), t0: t0 + (dur * 0.6) / 1.1, color },
  };
}

/** The frame a layer is drawn for: the time (ms) and the zoom. */
export interface DrawAt {
  now: number;
  zoom: number;
}

/** The wires a packet has gone along stay lit in its colour for a moment: the path an instruction took. */
export function drawTrails(g: pixi.Graphics, trails: Map<string, Trail>, { now, zoom }: DrawAt): void {
  g.clear();
  if (zoom < 0.2) {
    return;
  }
  for (const [id, t] of trails) {
    const age = now - t.t0;
    if (age > TRAIL_MS) {
      trails.delete(id);
      continue;
    }
    if (age < 0) {
      continue;
    }
    const a = 0.85 * (1 - age / TRAIL_MS);
    for (const line of t.lines) {
      for (const [i, q] of line.entries()) {
        if (i === 0) {
          g.moveTo(q[0], q[1]);
        } else {
          g.lineTo(q[0], q[1]);
        }
      }
      g.stroke({ width: 2.6, color: t.color, alpha: a, join: 'round' });
    }
  }
}

/** Packets: a bright head with a tail running along each line of the bundle. Returns the ones still on their way. */
export function drawPackets(
  g: pixi.Graphics,
  packets: Packet[],
  { now, zoom, ink }: DrawAt & { ink: string },
): Packet[] {
  g.clear();
  const live = packets.filter((p) => now < p.t0 + p.dur);
  if (zoom < 0.2) {
    return live;
  }
  for (const p of live) {
    const u = (now - p.t0) / p.dur;
    if (u < 0 || p.len < 2) {
      continue;
    }
    const e = u * u * (3 - 2 * u);
    const fade = Math.min(1, u * 8, (1 - u) * 5 + 0.2);
    for (const line of p.lines) {
      for (let i = 0; i < 6; i++) {
        const q = pointAt(line, Math.max(0, e - i * 0.025));
        g.circle(q[0], q[1], 4.6 - i * 0.6).fill({
          color: i === 0 ? mix(p.color, ink, 0.35) : p.color,
          alpha: fade * (1 - i * 0.15),
        });
      }
    }
  }
  return live;
}

/** What a pulse needs of a moving thing: where it is now, how far along its wire (`e`, 0..1), its opacity and colours. */
export interface PulseAt {
  key: string;
  x: number;
  y: number;
  moving: boolean;
  e: number;
  alpha: number;
  core: string;
  halo: string;
}

/** One pulse: a dot with a halo and a short tail, fading in and out at the ends of its way. `seen` collects the keys drawn. */
export function drawPulse(g: pixi.Graphics, drawn: { dots: Map<string, Dot>; seen: Set<string> }, p: PulseAt): void {
  let d = drawn.dots.get(p.key);
  if (!d) {
    d = { px: Number.NaN, py: Number.NaN, hist: [], lastHost: '', env: 1 };
    drawn.dots.set(p.key, d);
  }
  drawn.seen.add(p.key);
  const { x, y } = p;
  const dx = Number.isNaN(d.px) ? 0 : x - d.px,
    dy = Number.isNaN(d.py) ? 0 : y - d.py;
  d.px = x;
  d.py = y;
  if (!p.moving) {
    d.hist.length = 0;
    return;
  }
  if (Math.hypot(dx, dy) > 60) {
    d.hist.length = 0; // it passed from one trace into the next at a block's edge: no streak across the block
  }
  if (Math.hypot(dx, dy) > 1.2) {
    d.hist.push([x, y]);
    if (d.hist.length > 10) {
      d.hist.shift();
    }
  } else if (d.hist.length > 0) {
    d.hist.shift();
  }
  const env = ease(p.e / 0.2) * ease((1 - p.e) / 0.2) * p.alpha;
  for (const [i, q] of d.hist.entries()) {
    const f = (i + 1) / d.hist.length;
    g.circle(q[0], q[1], 2 + 5 * f).fill({ color: p.core, alpha: 0.4 * f * env });
  }
  g.circle(x, y, 11).fill({ color: p.halo, alpha: 0.3 * env });
  g.circle(x, y, 6).fill({ color: p.core, alpha: env }).stroke({ width: 1.6, color: p.halo, alpha: env });
}

/** One text of a cell: where it goes, its size and colour. */
interface TextAt {
  x: number;
  y: number;
  size: number;
  color: string;
}

/** A cell of two lines (or one, when `bottom` is empty) in the rect `rect`. */
export interface CellPair {
  top: string;
  bottom: string;
  rect: Rect;
  color: string;
}

/** A cell of one line: `fit` is the character count to size for, `cap` the largest size. */
export interface CellLine {
  text: string;
  rect: Rect;
  color: string;
  fit?: number | undefined;
  cap?: number | undefined;
}

function put(t: pixi.Text, str: string, { x, y, size, color }: TextAt): void {
  t.visible = str !== '';
  if (!str) {
    return;
  }
  if (t.text !== str) {
    t.text = str;
  }
  if (t.style.fill !== color) {
    t.style.fill = color;
  }
  t.position.set(x, y);
  t.scale.set(size / 20);
}

function conceal(t: pixi.Text | undefined): void {
  if (t) {
    t.visible = false;
  }
}

/** Texts of the cells of a structure: a pool, one or two lines per cell, set only when the string changes. */
export class CellTexts {
  private a: pixi.Text[] = [];
  private b: pixi.Text[] = [];
  constructor(private readonly layer: pixi.Container) {}
  private text(list: pixi.Text[], i: number, bold: boolean): pixi.Text {
    let t = list[i];
    if (!t) {
      t = new pixi.Text({
        text: '',
        style: { fontFamily: MONO, fontSize: 20, fontWeight: bold ? '700' : '500', fill: '#fff' },
        resolution: 2,
      });
      t.anchor.set(0.5);
      list[i] = t;
      this.layer.addChild(t);
    }
    return t;
  }
  /** One line (the mnemonic of a queue entry) or two (a name above, a value below) in the cell `r`. */
  set(i: number, { top, bottom, rect: r, color }: CellPair): void {
    const cx = r.x + r.w / 2,
      fit = (s: string, k: number) => Math.min(k, (r.w - 4) / Math.max(1, s.length * 0.62));
    if (r.h < 14 || r.w < 18) {
      this.hide(i);
      return;
    }
    if (bottom === '') {
      const size = Math.min(fit(top, 20), r.h * 0.6);
      put(this.text(this.a, i, true), top, { x: cx, y: r.y + r.h / 2, size, color });
      conceal(this.b[i]);
      return;
    }
    const s = Math.min(r.h * 0.3, 15);
    put(this.text(this.a, i, false), top, { x: cx, y: r.y + r.h * 0.3, size: Math.min(fit(top, s), s), color });
    const size = Math.min(fit(bottom, s * 1.15), s * 1.15);
    put(this.text(this.b, i, true), bottom, { x: cx, y: r.y + r.h * 0.68, size, color });
  }
  /** One line in a cell too small for `set`: as large as the cell's height and width allow (up to `cap`), left out below 3 px. */
  line(i: number, { text: str, rect: r, color, fit = str.length, cap = 15 }: CellLine): void {
    const size = Math.min(r.h * 0.85, (r.w - 1) / Math.max(1, fit * 0.62), cap);
    if (size < 3) {
      this.hide(i);
      return;
    }
    put(this.text(this.a, i, false), str, { x: r.x + r.w / 2, y: r.y + r.h / 2, size, color });
    conceal(this.b[i]);
  }
  hide(i: number): void {
    conceal(this.a[i]);
    conceal(this.b[i]);
  }
  hideFrom(n: number): void {
    for (let i = n; i < Math.max(this.a.length, this.b.length); i++) {
      this.hide(i);
    }
  }
  clear(): void {
    for (const t of [...this.a, ...this.b]) {
      t?.destroy();
    }
    this.a = [];
    this.b = [];
  }
}
