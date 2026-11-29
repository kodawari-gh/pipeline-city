/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
// The counter tier of a drive card (diskview.ts): the extent list, the legend by owner, the wear, the queue and the command at work, drawn on a backdrop with
// a pool of texts.

import type { Graphics, Text } from 'pixi.js';
import { box, mix } from '@/core/render/ink';
import type { Theme } from '@/core/render/theme';
import type { StorageSnap } from '@/worker/game/types';
import { accentOf } from './diskart';
import { fileColor } from './diskdata';
import type { DiskPlan } from './diskfloor';
import type { CounterRows, LegendRow } from './diskplan';
import type { DriveKind } from './drives';

/** The nodes of the counter tier: the backdrop with its bars, and the pool of texts. */
export interface CounterPanel {
  panelG: Graphics;
  texts: Text[];
}

/** What the counters show: the drive, its snapshot, its rows and the command at work (empty when idle). */
export interface Counters {
  kind: DriveKind;
  plan: DiskPlan;
  snap: StorageSnap;
  rows: CounterRows;
  now: string;
}

interface TextStyle {
  color: string;
  size?: number;
  a?: number;
}

/** The sheet being written: its size, font size, line height and two column starts. `put` takes the next text of the pool. */
interface Sheet {
  T: Theme;
  g: Graphics;
  w: number;
  h: number;
  fs: number;
  lh: number;
  x0: number;
  x1: number;
  put: (str: string, at: [number, number], style: TextStyle) => void;
}

/** The colour of a legend row's swatch. */
function swatchColor(T: Theme, { kind, slot }: LegendRow): string {
  if (kind === 'lost') {
    return mix(T.bad, T.bg, 0.5);
  }
  if (kind === 'bad') {
    return T.bad;
  }
  return kind === 'free' ? mix(T.die, T.ink, 0.2) : fileColor(T, kind, slot);
}

/** The colour of the state line: bad when burnt, a warning when the filesystem cannot be used. */
function stateColor(T: Theme, burnt: boolean, state: string): string {
  if (burnt) {
    return T.bad;
  }
  return state.includes('unmounted') || state === 'unformatted' ? T.ld : T.st;
}

function backdrop({ T, g, w, h }: Sheet, kind: DriveKind): void {
  g.clear();
  box(g, 0, 0, w, h, Math.min(w, h) * 0.03, {
    fill: mix(T.die, '#000000', 0.45),
    fa: 0.97,
    stroke: mix(T.line, accentOf(T, kind), 0.6),
    lw: Math.max(1.2, h * 0.008),
  });
}

/** The name of the drive and its state, along the top. */
function heading({ T, w, h, fs, x0, put }: Sheet, { snap, rows }: Counters): void {
  put(rows.title, [x0, h * 0.09], { color: T.ink, size: fs * 1.25 });
  put(rows.state, [w * 0.95 - rows.state.length * fs * 0.6, h * 0.09], {
    color: stateColor(T, snap.burnt, rows.state),
  });
}

/** The extents in LBA order, down the left. */
function extentList({ T, h, fs, lh, x0, put }: Sheet, rows: CounterRows): void {
  put('EXTENTS', [x0, h * 0.2], { color: T.mute, size: fs * 0.85 });
  for (const [i, e] of rows.extents.entries()) {
    put(e, [x0, h * 0.2 + lh * (i + 1)], { color: T.ink, a: 0.95 });
  }
  if (rows.moreExtents > 0) {
    put(`+${rows.moreExtents} more`, [x0, h * 0.2 + lh * (rows.extents.length + 1)], { color: T.mute, size: fs * 0.9 });
  }
}

/** What is on the drive, by owner, down the right. */
function legend({ T, g, h, fs, lh, x1, put }: Sheet, rows: CounterRows): void {
  put('WHAT IS ON IT', [x1, h * 0.2], { color: T.mute, size: fs * 0.85 });
  for (const [i, l] of rows.legend.slice(0, 5).entries()) {
    const y = h * 0.2 + lh * (i + 1);
    g.roundRect(x1, y - fs * 0.4, fs * 0.8, fs * 0.8, 2).fill({ color: swatchColor(T, l) });
    put(`${l.label}  ${l.blocks}`, [x1 + fs * 1.2, y], { color: T.ink, a: 0.95 });
  }
}

/** The wear bar and the queue lanes. */
function gauges({ T, g, w, h, fs, lh, x0, put }: Sheet, { wear, queue }: CounterRows): void {
  const by = h * 0.7,
    bw = w * 0.3;
  put(wear.text, [x0, by], { color: T.mute });
  g.roundRect(x0 + fs * 6, by - fs * 0.3, bw, fs * 0.6, fs * 0.3).fill({ color: '#000000', alpha: 0.45 });
  g.roundRect(x0 + fs * 6, by - fs * 0.3, Math.max(fs * 0.6, (bw * wear.pct) / 100), fs * 0.6, fs * 0.3).fill({
    color: wear.pct > 60 ? T.bad : T.ld,
  });
  put(queue.text, [x0, by + lh], { color: T.mute });
  for (let q = 0; q < queue.lanes; q++) {
    g.roundRect(x0 + fs * 6 + (q * bw) / queue.lanes, by + lh - fs * 0.3, bw / queue.lanes - 2, fs * 0.6, 2).fill({
      color: q < queue.lit ? T.st : mix(T.die, T.st, 0.15),
    });
  }
}

/** The health line and what the drive does now. */
function footer({ T, h, fs, lh, x0, put }: Sheet, { snap, rows, now }: Counters): void {
  const by = h * 0.7,
    hurt = snap.lostBlocks > 0 || snap.badGroups > 0;
  put(rows.health, [x0, by + lh * 2.2], { color: hurt ? T.ld : T.mute, size: fs * 0.9 });
  put(now || 'idle', [x0, by + lh * 3.4], { color: now ? T.ink : T.mute, size: fs * 0.95 });
}

/** Writes the counter tier; the texts of the pool it does not need are hidden. */
export function drawCounters(T: Theme, { panelG, texts }: CounterPanel, counters: Counters): void {
  const { w, h } = counters.plan,
    fs = Math.max(8, h * 0.05);
  let n = 0;
  const put: Sheet['put'] = (str, [x, y], { color, size = fs, a = 1 }) => {
    const t = texts[n++];
    if (!t) {
      return;
    }
    t.text = str;
    t.position.set(x, y);
    t.style.fontSize = size;
    t.style.fill = color;
    t.alpha = a;
    t.visible = true;
  };
  const sheet: Sheet = { T, g: panelG, w, h, fs, lh: fs * 1.55, x0: w * 0.05, x1: w * 0.54, put };
  backdrop(sheet, counters.kind);
  heading(sheet, counters);
  extentList(sheet, counters.rows);
  legend(sheet, counters.rows);
  gauges(sheet, counters.rows);
  footer(sheet, counters);
  for (const t of texts.slice(n)) {
    t.visible = false;
  }
}
