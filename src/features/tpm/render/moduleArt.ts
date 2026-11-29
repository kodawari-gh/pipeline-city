import { Container, Graphics } from 'pixi.js';
import * as accelart from '@/core/render/accelart';
import { box, disc, label, mix } from '@/core/render/ink';
import type { Theme } from '@/core/render/theme';
import type { Rect } from '../../board/render/layout/layout';
import { TSSOP28, tpmGeo } from './tpmlayout';
import { padlock } from './tpmpen';

// The TPM module's art (docs/ACCEL.md "Picker and board art"). The header's rectangles are in core/render/accelart.ts.

/**
 * The lid over the module's die, in board space: a dark plate with the module's name etched in it. The board's view (`TpmView`, tpmview.ts) fades it
 * away when zoomed in, like a card's shroud, and the die shows through; a shop tile has it as a still picture. The better module has a metal frame.
 */
export function tpmCover(T: Theme, visual: string, band: Rect): Container {
  const root = new Container(),
    g = new Graphics(),
    two = visual === 'tpm-2';
  root.addChild(g);
  box(g, band.x, band.y, band.w, band.h, 6, { fill: '#0b101c', stroke: two ? T.alu : T.line, lw: two ? 4 : 3 });
  if (two) {
    box(g, band.x + 6, band.y + 6, band.w - 12, band.h - 12, 4, {
      stroke: mix(T.alu, '#000000', 0.4),
      lw: 1.5,
      sa: 0.8,
    });
  }
  disc(g, band.x + 14, band.y + 14, 4.5, { fill: T.alu, fa: 0.85 });
  // the lock the module is named for
  padlock(
    g,
    { cx: band.x + band.w - 40, cy: band.y + band.h / 2 + 4, s: 30 },
    { closed: true, color: two ? T.alu : mix(T.ink, T.bg, 0.5), fill: '#0b101c' },
  );
  root.addChild(label('SECURE MODULE', band.x + 34, band.y + band.h * 0.34, 22, T.ink, { head: true, a: 0.9 }));
  root.addChild(
    label(two ? 'TPM 2.0' : 'TPM 1.2', band.x + 34, band.y + band.h * 0.62, 16, two ? T.alu : T.mute, {
      head: true,
      a: 0.9,
    }),
  );
  return root;
}

/**
 * The TPM module standing on its header: a small daughterboard, its chip under a lid, the header's pins soldered through its south end (the keyed
 * pin left out). `live`: on the board, where the view (tpmview.ts) draws the lid and the die.
 */
// oxlint-disable-next-line eslint/max-params -- art builder shape shared by the device painters: theme, visual, header, live
export function tpmArt(T: Theme, visual: string, h: accelart.HeaderBox, live = false): Container {
  const root = new Container(),
    g = new Graphics();
  root.addChild(g);
  const r = accelart.headerRect(h),
    geo = tpmGeo(visual, r),
    p = geo.pcb;
  const pcb = '#1f3b2e';
  box(g, p.x + 24, p.y + 58, p.w, p.h - 18, 8, { fill: '#000000', fa: 0.3 });
  box(g, p.x, p.y, p.w, p.h, 8, { fill: pcb, stroke: T.alu, lw: 4, sa: 0.6 });
  // the chip (a TSSOP-28 at its real size, the die drawn on its top): its legs, then its body
  const c = geo.chip;
  for (let k = 0; k < TSSOP28.legs; k++) {
    const x = c.x + c.w / 2 + (k - (TSSOP28.legs - 1) / 2) * TSSOP28.pitch - 3;
    g.rect(x, c.y - 20, 6, 20).rect(x, c.y + c.h, 6, 20);
  }
  g.fill('#a9afb7');
  box(g, c.x, c.y, c.w, c.h, 3, { fill: '#17191d' });
  for (let i = 0; i < h.cols; i++) {
    for (let j = 0; j < h.rows; j++) {
      if (i === h.key?.[0] && j === h.key[1]) {
        continue;
      }
      const x = r.x + 36 + i * 52,
        y = r.y + 36 + j * 52;
      disc(g, x, y, 15, { fill: '#a9afb7', stroke: mix(pcb, '#000000', 0.35), lw: 2 });
      disc(g, x - 3, y - 3, 6, { fill: '#ffffff', fa: 0.45 });
    }
  }
  // the chip's decoupling, between the lid and the pins
  for (const cx of [p.x + 40, p.x + 80, p.x + p.w - 66]) {
    box(g, cx, r.y - 8, 26, 14, 2, { fill: '#8a6a4a' });
    g.rect(cx, r.y - 8, 5, 14).rect(cx + 21, r.y - 8, 5, 14);
    // oxlint-disable-next-line unicorn/no-array-fill-with-reference-type -- Graphics.fill, not Array.fill: the object is its style
    g.fill({ color: T.alu, alpha: 0.9 });
  }
  root.addChild(label('TPM', p.x + 12, p.y + 4, 26, T.alu, { head: true, a: 0.9 }));
  if (!live) {
    root.addChild(tpmCover(T, visual, geo.band));
  }
  return root;
}
