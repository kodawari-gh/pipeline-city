/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
// The pipeline of a core tile's wash (diewash.ts): an in-order core as a row of cells, an out-of-order core as the usage of each structure.
import { box } from '@/core/render/ink';
import type { Theme } from '@/core/render/theme';
import type * as coretiles from '../core/coretiles';
import { addLabel, asleep, caption, captionSize } from './diewashkit';
import type { Frame, Label, Wash } from './diewashtypes';

/** The colour of an instruction in a cell or slot; `bubble` when there is none. */
function cellColor(T: Theme, cls: coretiles.TileCell, bubble: string): string {
  if (cls === null) {
    return bubble;
  }
  return cls === 'sys' ? T.mute : T[cls];
}

/** The measures of the rows of an out-of-order core. */
interface OooRows {
  row: number;
  barX: number;
  barW: number;
  /** A text of the rows, centred on `y`. */
  txt: (l: Pick<Label, 'text' | 'x' | 'y' | 'color'>, look?: { right?: boolean; alpha?: number }) => void;
}

function oooRows(wash: Wash, f: Frame, lead: coretiles.TileModel): OooRows {
  const { q, tx, tw } = f,
    row = q.h * 0.072,
    size = Math.max(9, row * 0.62),
    labelW = tw * 0.2,
    tagW = tw * 0.27;
  const dim = asleep(lead) ? 0.5 : 1;
  const txt: OooRows['txt'] = (l, { right = false, alpha = 1 } = {}) => {
    const t = addLabel(wash.texts, { ...l, size, spacing: 0.5, anchor: [right ? 1 : 0, 0.5] });
    t.alpha = alpha * dim;
  };
  return { row, barX: tx + labelW, barW: tw - labelW - tagW, txt };
}

/** One structure: its name, a slot per entry (a bar when there are too many), the occupancy and the reason it is stuck. */
function drawGauge(
  wash: Wash,
  f: Frame,
  { gau, rows, y }: { gau: coretiles.OooGauge; rows: OooRows; y: number },
): void {
  const { T, tx, tw } = f,
    { g } = wash,
    { row, barX, barW, txt } = rows,
    h = row * 0.62,
    cy = y + row * 0.5;
  txt({ text: gau.name, x: tx + 6, y: cy, color: T.mute });
  box(g, barX, cy - h / 2, barW, h, h * 0.25, { fill: T.line, fa: 0.25 });
  const n = gau.cap <= 24 ? gau.cap : 0;
  if (n > 0) {
    const sw = barW / n;
    for (const [i, s] of gau.slots.slice(0, n).entries()) {
      box(g, barX + i * sw + 1, cy - h / 2 + 1, Math.max(1, sw - 2), h - 2, 2, {
        fill: cellColor(T, s.cls, T.mute),
        fa: s.done ? 0.95 : 0.55,
      });
    }
  } else {
    g.roundRect(barX, cy - h / 2, barW * Math.min(1, gau.used / gau.cap), h, h * 0.25).fill({
      color: T.mul,
      alpha: 0.7,
    });
  }
  const used = { text: `${gau.used}/${gau.cap}`, x: barX + barW + 6, y: cy, color: gau.used >= gau.cap ? T.br : T.ink };
  txt(used, { alpha: 0.9 });
  if (gau.stall !== null && gau.stall !== '') {
    txt({ text: gau.stall, x: tx + tw, y: cy, color: T.br }, { right: true });
  }
}

/** The units: a cell each, filling as the instruction works through its latency. */
function drawUnits(
  wash: Wash,
  f: Frame,
  { units, rows, y }: { units: coretiles.OooUnit[]; rows: OooRows; y: number },
): void {
  const { T, tx, tw } = f,
    { g } = wash,
    { row, txt } = rows,
    uw = tw / units.length;
  for (const [i, u] of units.entries()) {
    const x = tx + i * uw,
      w = uw - 6,
      h = row * 0.62,
      cy = y + row * 0.3,
      idle = u.cls === null;
    box(g, x, cy - h / 2, w, h, h * 0.25, { fill: T.line, fa: 0.25 });
    if (!idle) {
      box(g, x, cy - h / 2, Math.max(h * 0.5, w * Math.max(0.12, u.progress)), h, h * 0.25, {
        fill: cellColor(T, u.cls, T.mute),
        fa: 0.9,
      });
    }
    txt({ text: u.name, x: x + 5, y: cy, color: idle ? T.mute : '#0b0d12' }, { alpha: idle ? 0.7 : 0.9 });
  }
}

/**
 * An out-of-order core as the usage of each structure: a row per structure (fetch queue, decode, scheduler, reorder buffer), a slot per entry in the
 * colour of the instruction in it (a finished reorder-buffer entry bright, a waiting one dim), the occupancy and the reason it is stuck at the end of
 * the row; under them the four units, each filling as its instruction goes through its latency.
 */
export function drawOoo(
  wash: Wash,
  f: Frame,
  { o, lead }: { o: coretiles.OooStages; lead: coretiles.TileModel },
): void {
  const { T, q, tx, tw, rad } = f,
    rows = oooRows(wash, f, lead),
    { row } = rows;
  let y = q.y + q.h * 0.4;
  box(wash.g, tx - 4, y - row * 0.2, tw + 8, row * 5.5, rad, { fill: T.bg, fa: 0.5, stroke: T.line, lw: 1.5, sa: 0.5 });
  for (const gau of o.gauges) {
    drawGauge(wash, f, { gau, rows, y });
    y += row;
  }
  drawUnits(wash, f, { units: o.units, rows, y });
}

/** The cells of the pipeline: their size and place. */
function cellRow({ q, tw }: Frame, count: number) {
  const cn = Math.max(1, count),
    cg = tw * 0.012,
    cw = (tw - cg * (cn - 1)) / cn;
  return { cg, cw, ch: Math.min(q.h * 0.1, cw * 0.8), cy: q.y + q.h * 0.58 };
}

const STAGE_NAMES = ['F', 'D', 'X', 'M', 'W'];

/** The pipeline: a recessed track with a cell per stage (or unit), the reorder buffer fill under it. */
export function drawCells(
  wash: Wash,
  f: Frame,
  { lead, inorder }: { lead: coretiles.TileModel; inorder: boolean },
): void {
  const { T, q, tx, tw, rad } = f,
    { g } = wash,
    { cells } = lead,
    { cg, cw, ch, cy } = cellRow(f, cells.length),
    fs = captionSize(q),
    stages = inorder && cells.length === STAGE_NAMES.length;
  box(g, tx - cg * 2, cy - ch * 0.35, tw + cg * 4, ch * 1.7 + (lead.fill > 0 ? ch * 0.35 : 0), rad, {
    fill: T.bg,
    fa: 0.55,
    stroke: T.line,
    lw: 1.5,
    sa: 0.5,
  });
  // the captions say what the picture is: a cell lights in the colour of the instruction in that stage (dark: a bubble), the bars are rates
  const title = stages ? 'PIPELINE  FETCH > WRITE-BACK' : 'EXECUTION UNITS';
  caption(wash, lead, { text: title, x: tx, y: cy - ch * 0.35 - fs * 1.5, color: T.mute, size: fs, anchor: [0, 0] });
  for (const [i, cls] of cells.entries()) {
    const x = tx + i * (cw + cg),
      bubble = cls === null;
    box(g, x, cy, cw, ch, ch * 0.18, { fill: cellColor(T, cls, T.line), fa: bubble ? 0.18 : 0.9 });
    if (!bubble) {
      box(g, x, cy, cw, ch, ch * 0.18, { stroke: T.ink, lw: 1.2, sa: 0.18 });
    }
    if (stages) {
      const t = addLabel(wash.texts, {
        text: STAGE_NAMES[i] ?? '',
        x: x + cw / 2,
        y: cy + ch / 2,
        anchor: [0.5, 0.5],
        size: ch * 0.55,
        weight: '700',
        color: bubble ? T.mute : '#0b0d12',
      });
      t.alpha = bubble ? 0.5 : 0.8;
    }
  }
  if (lead.fill > 0) {
    g.rect(tx, cy + ch * 1.25, tw, ch * 0.18).fill({ color: T.line, alpha: 0.3 });
    g.rect(tx, cy + ch * 1.25, tw * lead.fill, ch * 0.18).fill({ color: T.mul });
    const text = `REORDER BUFFER ${Math.round(lead.fill * 100)}%`;
    caption(wash, lead, { text, x: tx + tw, y: cy + ch * 1.25 + ch * 0.3, color: T.mul, size: fs, anchor: [1, 0] });
  }
}
