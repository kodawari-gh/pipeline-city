/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
import * as PIXI from 'pixi.js';
import { MONO } from '@/core/render/ink';
import * as screenModel from './screenmodel';
import { CYAN, INK, RED, RULE, RX, TRACK, X1 } from './screenview';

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
  private readonly g = new PIXI.Graphics();
  private readonly strip = new PIXI.Text({
    text: '',
    style: { fontFamily: MONO, fontSize: 46, fontWeight: '600', fill: INK },
    resolution: 2,
  });
  private sig = '';

  constructor() {
    super();
    this.addChild(this.g, this.strip);
    this.visible = false;
  }

  show(m: screenModel.FrameModel | null): void {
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
    for (const [i, v] of m.cells.entries()) {
      g.rect(ox + (i % m.cols) * cell, oy + Math.floor(i / m.cols) * cell, cell + 0.5, cell + 0.5).fill({
        color: screenModel.frameColor(v),
      });
    }
    for (let r = 0; r < m.rows; r++) {
      g.rect(ox, oy + r * cell + cell * 0.8, cell * m.cols, cell * 0.2).fill({ color: 0x00_00_00, alpha: 0.18 });
    }
    this.strip.position.set(RX, oy + cell * m.rows + 36);
    this.strip.text = m.status;
    this.strip.style.fill = stripInk(m.status);
  }
}
