/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
// The wash over one core tile of a multicore die (diemulti.ts): a column per logical core, the pipeline (diewashpipe.ts), the rate bar,
// and the core's border and selection ring.
import { box, mix } from '@/core/render/ink';
import type { LodRect } from '@/core/render/lod/lod';
import type { Theme } from '@/core/render/theme';
import type * as coretiles from '../core/coretiles';
import { addLabel, asleep, caption, captionSize, untinted } from './diewashkit';
import type { Frame, Wash } from './diewashtypes';
import { drawCells, drawOoo } from './diewashpipe';

/** What one tile's wash shows. */
export interface TileScene {
  T: Theme;
  /** The tile's rectangle on the die. */
  q: LodRect;
  models: coretiles.TileModel[];
  selected: boolean;
  /** The die is an in-order CPU. */
  inorder: boolean;
  /** Instructions per cycle at the full rate. */
  lanes: number;
}

const q8 = (v: number): number => Math.round(v * 8);

function oooSignature(o: coretiles.OooStages | null): string {
  if (!o) {
    return '';
  }
  const gauges = o.gauges.map((x) => {
    const slots = x.slots.map((c) => `${c.cls ?? '-'}${c.done ? 1 : 0}`).join('');
    return `${x.used}${x.stall ?? ''}${slots}`;
  });
  return gauges.join(',') + o.units.map((u) => `${u.cls ?? '-'}${q8(u.progress)}`).join('');
}

function tileSignature({ hw, selected, models }: coretiles.WashModel): string {
  const [lead] = models;
  if (!lead) {
    return String(hw);
  }
  const columns = models.map((m) => [m.tint, m.parked ? 1 : 0, m.sub].join(':')).join('/');
  const pipe = `${lead.cells.join('.')}${q8(lead.fill)}${oooSignature(lead.ooo)}`;
  return `${hw}${selected ? '*' : ''}${columns}${pipe}~${q8(lead.ipc)}:${q8(lead.stall)}d`;
}

/** Changes exactly when a wash has to be drawn again. */
export function washSignature(ws: coretiles.WashModel[]): string {
  return ws.map((w) => tileSignature(w)).join('|');
}

export function clearWash(w: Wash): void {
  w.g.clear();
  w.badge.clear();
  w.ring.clear();
  for (const t of w.texts.removeChildren()) {
    t.destroy();
  }
  for (const t of w.tagTexts.removeChildren()) {
    t.destroy();
  }
}

function frameOf(T: Theme, q: LodRect): Frame {
  const inset = Math.max(6, q.w * 0.012);
  return {
    T,
    q,
    inset,
    pw: q.w - 2 * inset,
    ph: q.h - 2 * inset,
    rad: Math.max(4, q.w * 0.012),
    tx: q.x + q.w * 0.07,
    tw: q.w * 0.86,
  };
}

/** The column of logical core `i` of `n`: its tinted panel under a small header. */
function drawColumn(wash: Wash, f: Frame, { m, i, n }: { m: coretiles.TileModel; i: number; n: number }): void {
  const { T, q, inset, pw, ph, rad } = f,
    { g } = wash,
    x = q.x + inset + (pw * i) / n,
    ww = pw / n,
    tinted = !untinted(m);
  box(g, x + inset * 0.5, q.y + inset * 1.5, ww - inset, ph - inset, rad, {
    fill: m.tint ?? T.line,
    fa: tinted ? 0.2 : 0.07,
    stroke: m.tint ?? T.line,
    lw: Math.max(1.5, q.w * 0.0035),
    sa: tinted ? 0.55 : 0.25,
  });
  if (i > 0) {
    g.rect(x - 0.5, q.y + inset * 3, 1.5, ph * 0.5).fill({ color: T.line, alpha: 0.5 });
  }
  const big = Math.max(24, Math.min(64, (q.h * 0.13) / (n > 2 ? 1.4 : 1)));
  const middle = { x: x + ww / 2, anchor: [0.5, 0.5] as [number, number] };
  const head = addLabel(wash.texts, {
    ...middle,
    text: m.label,
    y: q.y + q.h * 0.2,
    size: big,
    weight: '700',
    color: tinted ? T.ink : T.mute,
    spacing: big * 0.06,
  });
  const sub = addLabel(wash.texts, {
    ...middle,
    text: (asleep(m) ? 'zz ' : '') + m.sub,
    y: q.y + q.h * 0.2 + big * 0.85,
    size: big * 0.46,
    color: T.mute,
    spacing: big * 0.05,
  });
  if (asleep(m)) {
    head.alpha = 0.6;
    sub.alpha = 0.6;
  }
}

/** The tile as a recessed panel in the die's own style: a tinted bed, a hairline frame, one column per logical core. */
function drawBed(wash: Wash, f: Frame, models: coretiles.TileModel[]): void {
  const { T, q, inset, pw, ph, rad } = f;
  box(wash.g, q.x + inset, q.y + inset, pw, ph, rad, { fill: mix(T.die, T.bg, 0.35), fa: 1 });
  for (const [i, m] of models.entries()) {
    drawColumn(wash, f, { m, i, n: models.length });
  }
}

/** The rate bar: the instructions per cycle in the core's colour (of the tile's width), the cycles lost to stalls in red from the other end. */
function drawRates(wash: Wash, f: Frame, { lead, lanes }: { lead: coretiles.TileModel; lanes: number }): void {
  const { T, q, tx, tw: bw } = f,
    { g } = wash,
    by = q.y + q.h * 0.8,
    bh = Math.max(5, q.h * 0.035),
    fs = captionSize(q);
  box(g, tx, by, bw, bh, bh / 2, { fill: T.line, fa: 0.3 });
  if (!asleep(lead)) {
    box(g, tx, by, Math.max(bh, bw * Math.min(1, lead.ipc / lanes)), bh, bh / 2, { fill: lead.color, fa: 1 });
    const sw = bw * Math.min(1, lead.stall);
    if (sw > bh) {
      box(g, tx + bw - sw, by, sw, bh, bh / 2, { fill: T.br, fa: 0.85 });
    }
  }
  const ipc = `IPC ${lead.ipc.toFixed(2)} (work done per cycle)`;
  caption(wash, lead, { text: ipc, x: tx, y: by + bh * 1.6, color: lead.color, size: fs, anchor: [0, 0] });
  const stalled = `STALLED ${Math.round(lead.stall * 100)}%`;
  caption(wash, lead, {
    text: stalled,
    x: tx + bw,
    y: by + bh * 1.6 + fs * 1.4,
    color: T.br,
    size: fs,
    anchor: [1, 0],
  });
}

/** The core's border and selection ring: they stay when the wash has faded, so a core you zoomed into still says which it is. */
function drawTags(wash: Wash, f: Frame, { lead, selected }: { lead: coretiles.TileModel; selected: boolean }): void {
  const { T, q, rad } = f,
    lw = Math.max(2, q.w * 0.004);
  wash.badge
    .roundRect(q.x, q.y, q.w, q.h, rad)
    .stroke({ color: lead.color, width: lw, alpha: asleep(lead) ? 0.35 : 0.9 });
  if (selected) {
    const o = lw * 2.5;
    box(wash.ring, q.x - o, q.y - o, q.w + 2 * o, q.h + 2 * o, rad + o, { stroke: T.ink, lw: lw * 1.2, sa: 0.85 });
  }
}

/** Draws the wash and the tags of one tile. */
export function drawTileWash(wash: Wash, { T, q, models, selected, inorder, lanes }: TileScene): void {
  const [lead] = models;
  if (!lead) {
    return;
  }
  const f = frameOf(T, q);
  drawBed(wash, f, models);
  if (lead.ooo) {
    drawOoo(wash, f, { o: lead.ooo, lead });
  } else {
    drawCells(wash, f, { lead, inorder });
  }
  drawRates(wash, f, { lead, lanes });
  drawTags(wash, f, { lead, selected });
}
