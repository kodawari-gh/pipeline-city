/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
// The board drawing's quiet decoration (a tiny QR and hex patch) and its silkscreen model lines.

import { brandSprite } from '@/core/render/brands/pixi';
import { box } from '@/core/render/ink';
import { BOARD_TIERS } from '../sim/specs';
import * as scene from './boardScene';
import * as layout from './layout/layout';

type Scene = scene.Scene;
type Rect = layout.Rect;

function hexPoly(cx: number, cy: number, r: number): number[] {
  const p: number[] = [];
  for (let k = 0; k < 6; k++) {
    const a = k * 1.047 + 0.52;
    p.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  return p;
}

function hexPatch({ g, T, P }: Scene, hx: Rect, rand: () => number): void {
  const hr = 46,
    cells: [number, number, number][] = [];
  for (let q = 0; q < 8; q++) {
    for (let r = 0; r < 3; r++) {
      const cx = hx.x + 60 + q * hr * 1.73 + (r % 2) * hr * 0.865,
        cy = hx.y + 50 + r * hr * 1.5;
      cells.push([cx, cy, rand()]);
    }
  }
  for (const [cx, cy] of cells) {
    g.poly(hexPoly(cx, cy, hr - 4));
  }
  g.stroke({ width: 4, color: P.edge, alpha: 0.7 });
  for (const [cx, cy] of cells.filter((cell) => cell[2] < 0.2)) {
    g.poly(hexPoly(cx, cy, hr - 4));
  }
  g.fill({ color: T.br, alpha: 0.14 });
}

function qrPatch({ g, P }: Scene, q: Rect, rand: () => number): void {
  const n = 14,
    s = (q.w - 40) / n;
  box(g, q.x, q.y, q.w, q.h, 10, { fill: P.dark, stroke: P.edge, lw: 4 });
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const corner = (i < 4 && j < 4) || (i > n - 5 && j < 4) || (i < 4 && j > n - 5);
      const on = corner ? i % 3 !== 1 || j % 3 !== 1 : rand() < 0.45;
      if (on) {
        g.rect(q.x + 20 + i * s, q.y + 20 + j * s, s - 1, s - 1);
      }
    }
  }
  g.fill({ color: P.silkHi, alpha: 0.5 });
}

/** The bottom silkscreen sits above the trim lines (south - 150 and below), clear of the header row and the holes. */
function modelLines(sc: Scene): void {
  const { P, labels, skin, tier, south, geo } = sc;
  if (skin.trim >= 2) {
    scene.silkText(sc, 'OVERCLOCK READY', { x: -800, y: south - 195, s: 36, a: 0.6 });
  }
  // the board maker's lockup (`core/render/brands`) in the silkscreen's ink, over the model line
  const mx = Math.min(1300, layout.BD.x + layout.BD.w - 1150);
  const maker = { x: mx, y: south - 290, h: 64, ink: P.silk, acc: null, align: 'left' as const, alpha: 0.8 };
  labels.addChild(brandSprite('kitsune', maker));
  const name = (BOARD_TIERS[tier]?.name ?? 'BOARD').toUpperCase();
  scene.silkText(sc, `MB-${tier + 1}000 · ${name} · ${geo.form.toUpperCase()} · REV A`, {
    x: mx,
    y: south - 215,
    s: 40,
    a: 0.8,
  });
}

export function drawDeco(sc: Scene): void {
  const rand = layout.rng(layout.BOARD_SEED);
  const { hex, qr } = sc.geo;
  if (hex) {
    hexPatch(sc, hex, rand);
  }
  if (qr) {
    qrPatch(sc, qr, rand);
  }
  modelLines(sc);
}
