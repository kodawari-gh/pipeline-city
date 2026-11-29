/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
import { box, disc, mix } from '@/core/render/ink';
import type * as layout from './layout/layout';
import * as boardParts from './boardParts';

// The passive parts of the board (capacitors, chokes, power stages, SMD strips, via stitching) and the regulator phases built from them.
// Same drawing rules as boardParts.ts.

/** An electrolytic or polymer capacitor seen from above: a can with a polarity band and a vent cross. */
export function cap(c: boardParts.Ctx, at: { x: number; y: number; r: number }, accent?: string): void {
  const { g, P } = c,
    { x, y, r } = at;
  c.solid?.({ kind: 'cap', x, y, r });
  disc(g, x + 6, y + 9, r, { fill: '#000000', fa: 0.3 });
  disc(g, x, y, r, { fill: P.panel, stroke: accent ?? P.via, lw: 5, sa: 0.75 });
  disc(g, x, y, r * 0.66, { fill: mix(P.panel, '#ffffff', 0.06), stroke: P.edge, lw: 3, sa: 0.8 });
  g.moveTo(x + Math.cos(2.2) * r * 0.84, y + Math.sin(2.2) * r * 0.84)
    .arc(x, y, r * 0.84, 2.2, 4.1)
    .stroke({ width: Math.max(5, r * 0.2), color: P.silkHi, alpha: 0.55 });
  g.moveTo(x - r * 0.28, y - r * 0.1)
    .lineTo(x + r * 0.28, y + r * 0.1)
    .moveTo(x - r * 0.28, y + r * 0.1)
    .lineTo(x + r * 0.28, y - r * 0.1)
    .stroke({ width: 3, color: P.edge, alpha: 0.7 });
}

/** A power inductor (metal-alloy choke): block, bevel, a winding cut across it. */
function choke(c: boardParts.Ctx, area: layout.Rect) {
  const { g, P } = c,
    { x, y, w, h } = area;
  c.solid?.({ kind: 'choke', x: x + w / 2, y: y + h / 2, w, h });
  boardParts.shadow(c, area, { r: 14, off: 12, a: 0.32 });
  box(g, x, y, w, h, 14, { fill: mix(P.dark, P.panel, 0.2), stroke: P.edge, lw: 5 });
  box(g, x + 12, y + 12, w - 24, h - 24, 8, { fill: mix(P.dark, P.panel, 0.45), stroke: P.copper, lw: 6, sa: 0.7 });
  g.moveTo(x + w * 0.5, y + 16)
    .lineTo(x + w * 0.5, y + h - 16)
    .stroke({ width: 5, color: P.copper, alpha: 0.55 });
  g.rect(x + 8, y + 6, w - 16, 5).fill({ color: '#ffffff', alpha: 0.08 });
}

/** A DrMOS power stage: a square package with a heat pad and legs on three sides. */
function powerStage(c: boardParts.Ctx, at: { x: number; y: number }, s: number) {
  const { g, P } = c,
    { x, y } = at;
  c.solid?.({ kind: 'stage', x: x + s / 2, y: y + s / 2, w: s, h: s });
  for (let i = 0; i < 7; i++) {
    const t = (i + 0.7) * (s / 7.4);
    g.rect(x - 16, y + t, 18, 11)
      .rect(x + s - 2, y + t, 18, 11)
      .rect(x + t, y + s - 2, 11, 18);
  }
  g.fill({ color: P.via, alpha: 0.7 });
  box(g, x, y, s, s, 8, { fill: P.dark, stroke: P.edge, lw: 4 });
  box(g, x + s * 0.18, y + s * 0.18, s * 0.64, s * 0.64, 4, { fill: mix(P.dark, P.copper, 0.35), fa: 0.9 });
  disc(g, x + 18, y + 18, 7, { fill: P.silk, fa: 0.5 });
  g.rect(x + 6, y + 5, s - 12, 4).fill({ color: '#ffffff', alpha: 0.06 });
}

/** A strip of small SMD passives (capacitors, resistors) in a line. */
export function smd(
  c: boardParts.Ctx,
  strip: { x: number; y: number; n: number; dx: number; dy: number; w?: number; h?: number; a?: number },
): void {
  const { g, P } = c,
    { x, y, n, dx, dy, w = 30, h = 18, a = 0.9 } = strip;
  for (let i = 0; i < n; i++) {
    g.rect(x + i * dx - w / 2, y + i * dy - h / 2, w, h);
    c.solid?.({ kind: 'smd', x: x + i * dx, y: y + i * dy, w, h });
  }
  g.fill({ color: P.panel, alpha: a });
  for (let i = 0; i < n; i++) {
    g.rect(x + i * dx - w / 2, y + i * dy - h / 2, w * 0.24, h).rect(
      x + i * dx + w / 2 - w * 0.24,
      y + i * dy - h / 2,
      w * 0.24,
      h,
    );
  }
  g.fill({ color: P.via, alpha: 0.65 });
}

/** Via dots on a regular grid inside a rect (a ground / power pour's stitching). */
export function stitch(c: boardParts.Ctx, r: layout.Rect, dots: { pitch: number; rad?: number; a?: number }): void {
  const { g, P } = c,
    { pitch, rad = 6, a = 0.35 } = dots;
  for (let x = r.x + pitch / 2; x < r.x + r.w; x += pitch) {
    for (let y = r.y + pitch / 2; y < r.y + r.h; y += pitch) {
      g.circle(x, y, rad);
    }
  }
  g.fill({ color: P.tent, alpha: a });
}

/** One CPU VRM phase block: input feed, power stage, choke, output capacitors, the traces between them. Flow is top to bottom. */
export function vrmPhaseArt(c: boardParts.Ctx, r: layout.Rect, phase: { empty: boolean; railY: number }): void {
  const { g, P } = c,
    { empty, railY } = phase;
  box(g, r.x, r.y, r.w, r.h, 18, { fill: P.dark, fa: 0.3, stroke: P.edge, lw: 4, sa: 0.5 });
  if (empty) {
    return;
  }
  const fx = r.x + 24,
    fy = r.y + 40,
    ps = 130;
  // input: a stub from the rail down to the power stage and the input capacitors
  g.rect(r.x + 60 - 14, railY + 22, 28, fy - railY - 22).fill({ color: P.pour });
  smd(c, { x: r.x + 232, y: r.y + 42, n: 3, dx: 0, dy: 36, w: 34, h: 20 }); // input decoupling
  g.moveTo(r.x + 232, r.y + 20)
    .lineTo(r.x + 232, railY + 22)
    .stroke({ width: 10, color: P.pour });
  powerStage(c, { x: fx, y: fy }, ps);
  // phase node: power stage to choke, a short fat trace
  g.rect(r.x + 60 - 20, fy + ps + 2, 40, 40).fill({ color: P.pour });
  choke(c, { x: r.x + 20, y: r.y + 214, w: 160, h: 150 });
  // output: the choke's output goes right and down to the capacitors, then into the plane
  g.moveTo(r.x + 180, r.y + 290)
    .lineTo(r.x + 265, r.y + 290)
    .lineTo(r.x + 265, r.y + r.h - 4)
    .stroke({ width: 26, color: P.pour, join: 'round', cap: 'butt' });
  cap(c, { x: r.x + 265, y: r.y + 250, r: 40 });
  cap(c, { x: r.x + 265, y: r.y + 345, r: 40 });
  smd(c, { x: r.x + 30, y: r.y + 420, n: 5, dx: 56, dy: 0, w: 24, h: 30, a: 0.8 });
}

/** The memory regulator's phase block (small): power stage, choke, one capacitor. Flow is top to bottom into the rail. */
export function dramPhaseArt(c: boardParts.Ctx, r: layout.Rect, railY: number): void {
  const { g, P } = c;
  box(g, r.x, r.y, r.w, r.h, 14, { fill: P.dark, fa: 0.3, stroke: P.edge, lw: 4, sa: 0.5 });
  g.rect(r.x + 40, railY + 18, 24, r.y + 30 - railY - 18).fill({ color: P.pour });
  powerStage(c, { x: r.x + 14, y: r.y + 30 }, 90);
  smd(c, { x: r.x + 128, y: r.y + 60, n: 3, dx: 0, dy: 32, w: 28, h: 18 });
  g.rect(r.x + 40, r.y + 122, 30, 26).fill({ color: P.pour });
  // the output pour from under the choke down to the rail, the capacitor below the choke standing on it
  g.moveTo(r.x + 124, r.y + 196)
    .lineTo(r.x + 124, r.y + r.h - 4)
    .stroke({ width: 22, color: P.pour });
  choke(c, { x: r.x + 14, y: r.y + 148, w: 110, h: 88 });
  cap(c, { x: r.x + 122, y: r.y + 266, r: 28 });
}
