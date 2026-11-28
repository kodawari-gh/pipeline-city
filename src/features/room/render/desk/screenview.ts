import * as PIXI from 'pixi.js';
import { MONO } from '@/core/render/ink';
import * as screenModel from './screenmodel';

// The graphics display's screen (docs/render/live.md "Screen modes"): the OS dashboard drawn at the screen's design size
// (SCREEN_D, 3120x1755) with a Graphics for gauges and pooled Texts for the words. It repaints only when the model changes.

const INK = '#7dffb0',
  DIM = '#52a981',
  RULE = '#2f5a46',
  AMBER = '#ffc247',
  CYAN = '#4fe3ff',
  RED = '#ff6b5e',
  TRACK = '#16241e';
const TONE: Record<screenModel.Tone, string> = { ok: INK, warn: AMBER, bad: RED, dim: DIM };

const W = 3120,
  X0 = 90,
  X1 = W - 90;
/** Left column (machine gauges) and right column (process table). */
const LX = X0,
  LR = 1340,
  RX = 1440;
const BAR_X = 540,
  BAR_W = 360;
/** The process table's columns. */
const COLS = { pid: RX, name: RX + 200, state: RX + 740, mem: RX + 950, time: X1 };
/** Any status but these two is amber. */
const STATUS_INK: Partial<Record<string, string>> = { READY: DIM, RUNNING: INK };
const PROC_INK = { run: INK, wait: DIM, done: AMBER } as const;
const PROMPT_INK = { ok: INK, warn: AMBER, dim: DIM } as const;

type At = readonly [x: number, y: number];
interface Look {
  size: number;
  color: string;
  right?: boolean;
  weight?: string;
}

export class ScreenView extends PIXI.Container {
  private g = new PIXI.Graphics();
  private pool: PIXI.Text[] = [];
  private used = 0;
  private sig = '';

  constructor() {
    super();
    this.addChild(this.g);
    this.visible = false;
  }

  /** Show the dashboard for `m` (null hides it). */
  show(m: screenModel.DashModel | null) {
    this.visible = m !== null;
    if (!m) {
      this.sig = '';
      return;
    }
    const sig = screenModel.dashSig(m);
    if (sig === this.sig) {
      return;
    }
    this.sig = sig;
    this.draw(m);
  }

  private put(str: string, [x, y]: At, { size, color, right = false, weight = '600' }: Look) {
    let t = this.pool[this.used++];
    if (!t) {
      t = new PIXI.Text({
        text: '',
        style: { fontFamily: MONO, fontSize: size, fontWeight: weight as PIXI.TextStyleFontWeight, fill: color },
        resolution: 2,
      });
      this.pool.push(t);
      this.addChild(t);
    }
    t.visible = true;
    if (t.text !== str) {
      t.text = str;
    }
    const st = t.style;
    if (st.fontSize !== size) {
      st.fontSize = size;
    }
    if (st.fill !== color) {
      st.fill = color;
    }
    if (st.fontWeight !== weight) {
      st.fontWeight = weight as PIXI.TextStyleFontWeight;
    }
    t.anchor.set(right ? 1 : 0, 0);
    t.position.set(x, y);
  }

  private draw(m: screenModel.DashModel) {
    const { g } = this;
    g.clear();
    this.used = 0;

    this.header(m);
    // the left column: the machine's gauges, the memory, then the IPC sparkline
    let y = 330;
    for (const b of m.bars) {
      this.gauge(b, y);
      y += 120;
    }
    y += 10;
    if (m.mem) {
      this.memory(m.mem, y);
      y += 190;
    }
    this.sparkline(m, y);
    this.table(m);
    // the line at the bottom
    if (m.prompt) {
      this.put(m.prompt, [X0, 1590], { size: 90, color: PROMPT_INK[m.promptTone], weight: '700' });
    }

    for (let i = this.used; i < this.pool.length; i++) {
      this.pool[i]!.visible = false;
    }
  }

  private header(m: screenModel.DashModel): void {
    this.put(m.title, [X0, 40], { size: 120, color: INK, weight: '700' });
    const color = STATUS_INK[m.status] ?? AMBER;
    this.put(m.status, [X1, 56], { size: 96, color, right: true, weight: '700' });
    this.put(m.sub, [X0, 180], { size: 70, color: DIM });
    this.g.rect(X0, 290, X1 - X0, 5).fill({ color: RULE });
  }

  private gauge(b: screenModel.DashModel['bars'][number], y: number): void {
    const { g } = this;
    this.put(b.label, [LX, y + 14], { size: 70, color: DIM });
    g.roundRect(BAR_X, y + 20, BAR_W, 56, 14).fill({ color: TRACK });
    if (b.frac > 0) {
      g.roundRect(BAR_X, y + 20, Math.max(28, BAR_W * b.frac), 56, 14).fill({ color: TONE[b.tone], alpha: 0.9 });
    }
    if (b.mark !== undefined) {
      g.rect(BAR_X + BAR_W * b.mark - 3, y + 8, 6, 80).fill({ color: AMBER, alpha: 0.9 });
    }
    this.put(b.text, [LR, y + 14], { size: 70, color: TONE[b.tone === 'ok' ? 'dim' : b.tone], right: true });
  }

  private memory(mem: NonNullable<screenModel.DashModel['mem']>, y: number): void {
    const { g } = this;
    this.put(mem.label, [LX, y + 14], { size: 70, color: DIM });
    let x = BAR_X;
    g.roundRect(BAR_X, y + 20, BAR_W, 56, 14).fill({ color: TRACK });
    for (const p of mem.parts) {
      const w = BAR_W * Math.max(0, p.frac);
      if (p.tone !== 'free' && w > 0) {
        g.rect(x, y + 20, Math.max(4, w), 56).fill({ color: p.tone === 'sys' ? DIM : CYAN, alpha: 0.9 });
      }
      x += w;
    }
    this.put(mem.text, [LX, y + 100], { size: 56, color: DIM });
  }

  /** The IPC sparkline with its caption, and the network line under it. */
  private sparkline(m: screenModel.DashModel, y: number): void {
    const { g } = this;
    this.put(m.ipcText, [LX, y], { size: 64, color: INK });
    const gy = y + 90,
      gh = 200,
      gw = LR - LX;
    g.rect(LX, gy, gw, gh).fill({ color: TRACK });
    if (m.ipc.length > 1) {
      const top = Math.max(1, ...m.ipc) * 1.15,
        step = gw / Math.max(1, m.ipc.length - 1);
      m.ipc.forEach((v, i) => {
        const px = LX + i * step,
          py = gy + gh - 10 - (gh - 20) * (v / top);
        if (i) {
          g.lineTo(px, py);
        } else {
          g.moveTo(px, py);
        }
      });
      g.stroke({ width: 7, color: INK, alpha: 0.95 });
    }
    this.put(m.net, [LX, gy + gh + 50], { size: 64, color: DIM });
  }

  /** The process table. */
  private table(m: screenModel.DashModel): void {
    const { g } = this;
    g.rect(RX - 30, 330, 5, 1090).fill({ color: RULE });
    const hy = 330,
      head = { size: 64, color: DIM };
    this.put('PID', [COLS.pid, hy], head);
    this.put('NAME', [COLS.name, hy], head);
    this.put('STATE', [COLS.state, hy], head);
    this.put('MEM', [COLS.mem, hy], head);
    this.put('TIME', [COLS.time, hy], { ...head, right: true });
    g.rect(RX, hy + 84, X1 - RX, 4).fill({ color: RULE });
    let ry = hy + 110;
    for (const p of m.procs) {
      this.row(p, ry);
      ry += 124;
    }
    if (m.more) {
      this.put(`+${m.more} MORE`, [COLS.name, ry], { size: 66, color: DIM });
    }
  }

  private row(p: screenModel.DashModel['procs'][number], y: number): void {
    const cell = { size: 76, color: PROC_INK[p.tone] };
    if (p.tone === 'run') {
      this.g.roundRect(RX - 14, y - 8, X1 - RX + 28, 112, 14).fill({ color: INK, alpha: 0.12 });
    }
    this.put(p.pid, [COLS.pid, y], cell);
    this.put(p.name.slice(0, 11), [COLS.name, y], cell);
    this.put(p.state, [COLS.state, y], cell);
    this.put(p.mem, [COLS.mem, y], cell);
    this.put(p.time, [COLS.time, y], { ...cell, right: true });
  }
}

/** The status strip's colour: red on a fault, cyan while the card draws. */
function stripInk(status: string): string {
  if (status.includes('FAULT')) {
    return RED;
  }
  return status.includes('DRAWING') ? CYAN : INK;
}

/**
 * The GPU's picture, a panel of the dashboard under the process table (the graphics display with its cable on a card): the card's output as a
 * grid of coloured cells (`frameColor`) with a status strip under it. Repainted only when the frame or the strip changes.
 */
export class FrameView extends PIXI.Container {
  private g = new PIXI.Graphics();
  private strip = new PIXI.Text({
    text: '',
    style: { fontFamily: MONO, fontSize: 46, fontWeight: '600' as PIXI.TextStyleFontWeight, fill: INK },
    resolution: 2,
  });
  private sig = '';

  constructor() {
    super();
    this.addChild(this.g, this.strip);
    this.visible = false;
  }

  show(m: screenModel.FrameModel | null) {
    this.visible = m !== null;
    if (!m) {
      this.sig = '';
      return;
    }
    const sig = `${m.status}|${m.cells.map((c) => Math.round(c * 255)).join(',')}`;
    if (sig === this.sig) {
      return;
    }
    this.sig = sig;
    const { g } = this,
      area = { x: RX, y: 940, w: X1 - RX, h: 690 }; // the 64 x 40 picture (16:10) takes the rest of the screen's height
    const cell = Math.min(area.w / m.cols, area.h / m.rows);
    const ox = area.x + (area.w - cell * m.cols) / 2,
      oy = area.y;
    g.clear();
    g.rect(RX, 900, X1 - RX, 5).fill({ color: RULE });
    g.rect(ox - 10, oy - 10, cell * m.cols + 20, cell * m.rows + 20)
      .fill({ color: TRACK })
      .stroke({ width: 4, color: RULE });
    // a seamless picture (no gaps), with a dark line under every row like a scanline
    m.cells.forEach((v, i) =>
      g
        .rect(ox + (i % m.cols) * cell, oy + Math.floor(i / m.cols) * cell, cell + 0.5, cell + 0.5)
        .fill({ color: screenModel.frameColor(v) }),
    );
    for (let r = 0; r < m.rows; r++) {
      g.rect(ox, oy + r * cell + cell * 0.8, cell * m.cols, cell * 0.2).fill({ color: 0x00_00_00, alpha: 0.18 });
    }
    this.strip.position.set(RX, oy + cell * m.rows + 36);
    this.strip.text = m.status;
    this.strip.style.fill = stripInk(m.status);
  }
}
