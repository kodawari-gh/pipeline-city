/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
// The parts of a drive that move while it is busy (`drawDriveLive`): the hard disk's platter and head arm, the activity LEDs and the burnt cross.
// Live (frame.ts) redraws them from the game clock.

import type { Graphics } from 'pixi.js';
import { box, disc, mix } from '@/core/render/ink';
import type { Theme } from '@/core/render/theme';
import type * as boardLayout from '../../board/render/layout/layout';
import { armTip } from './diskplan';
import * as drives from './drives';

interface DriveLiveState {
  /** Platter rotation (rad) and head arm swing 0..1. */
  spin: number;
  head: number;
  /** 0..1 activity LED brightness. */
  led: number;
  burnt: boolean;
}

/** Which drive to draw, and in what state. */
export interface LiveDrive {
  kind: drives.DriveKind;
  slot: string;
  state: DriveLiveState;
}

type Point = [number, number];

const PLATTER_R = 190;

/** What the parts are drawn on, and in which colours. */
interface Pen {
  g: Graphics;
  T: Theme;
}

/** The platter: a mirror disc whose sheen wedges, clamp screws and index mark turn with `spin`, so the turning shows even at speed. */
function platter({ g, T }: Pen, [cx, cy]: Point, spin: number): void {
  const R = PLATTER_R,
    rim = mix(T.line, T.alu, 0.5);
  disc(g, cx, cy, R, { fill: '#1b2333', stroke: rim, lw: 4 });
  for (const rr of [172, 140, 108, 80]) {
    g.circle(cx, cy, rr);
  }
  g.stroke({ width: 2, color: T.alu, alpha: 0.2 });
  for (let k = 0; k < 2; k++) {
    const a0 = spin + k * Math.PI;
    g.moveTo(cx, cy)
      .arc(cx, cy, R - 4, a0 - 0.28, a0 + 0.28)
      .closePath()
      .fill({ color: '#ffffff', alpha: 0.07 });
    g.moveTo(cx, cy)
      .arc(cx, cy, R - 4, a0 + 0.9 - 0.08, a0 + 0.9 + 0.08)
      .closePath()
      .fill({ color: '#ffffff', alpha: 0.04 });
  }
  disc(g, cx, cy, 56, { fill: mix('#1b2333', T.ink, 0.12), stroke: T.line, lw: 3 }); // the clamp ring
  for (let k = 0; k < 6; k++) {
    const a = spin + (k * Math.PI) / 3;
    disc(g, cx + Math.cos(a) * 42, cy + Math.sin(a) * 42, k === 0 ? 7 : 5, {
      fill: k === 0 ? T.ld : drives.metalHi(T),
      stroke: T.line,
      lw: 1.5,
    });
  }
  disc(g, cx, cy, 16, { fill: drives.metal(T), stroke: T.line, lw: 3 });
}

/** The arm in its present swing: the pivot `p`, the tip, the unit vector along the arm `u` and the one across it `n`. */
interface Arm {
  px: number;
  py: number;
  tip: { x: number; y: number };
  ux: number;
  uy: number;
  nx: number;
  ny: number;
}

function armAt(b: boardLayout.Rect, head: number): Arm {
  const cx = b.x + 235,
    cy = b.y + 222,
    px = b.x + 410,
    py = b.y + 398,
    len = Math.hypot(cx - px, cy - py) - 40;
  const tip = armTip({ px, py, len }, { cx, cy }, 182 - 128 * head),
    ux = (tip.x - px) / len,
    uy = (tip.y - py) / len;
  return { px, py, tip, ux, uy, nx: -uy, ny: ux };
}

/** The voice coil on the far side of the pivot. */
function voiceCoil({ g, T }: Pen, { px, py, ux, uy, nx, ny }: Arm): void {
  g.poly([
    px + nx * 20 - ux * 12,
    py + ny * 20 - uy * 12,
    px + nx * 30 - ux * 74,
    py + ny * 30 - uy * 74,
    px - nx * 30 - ux * 74,
    py - ny * 30 - uy * 74,
    px - nx * 20 - ux * 12,
    py - ny * 20 - uy * 12,
  ])
    .fill({ color: mix(T.ld, '#000000', 0.35) })
    .stroke({ width: 3, color: T.ld, alpha: 0.7 });
}

/** The head arm, on its pivot: it swings on an arc of fixed length, so the tip runs the rings from the rim (parked) in towards the hub. */
function headArm(pen: Pen, b: boardLayout.Rect, { head, led: lit }: DriveLiveState): void {
  const { g, T } = pen,
    arm = armAt(b, head),
    { px, py, tip, ux, uy, nx, ny } = arm;
  voiceCoil(pen, arm);
  g.poly([
    px + nx * 17,
    py + ny * 17,
    tip.x + nx * 5,
    tip.y + ny * 5,
    tip.x - nx * 5,
    tip.y - ny * 5,
    px - nx * 17,
    py - ny * 17,
  ])
    .fill({ color: mix(T.mute, T.ink, 0.35), alpha: 0.97 })
    .stroke({ width: 3, color: mix(T.line, T.ink, 0.3) });
  g.moveTo(px, py).lineTo(tip.x, tip.y).stroke({ width: 4, color: '#ffffff', alpha: 0.16 });
  g.poly([
    tip.x + nx * 11,
    tip.y + ny * 11,
    tip.x + ux * 20 + nx * 8,
    tip.y + uy * 20 + ny * 8,
    tip.x + ux * 20 - nx * 8,
    tip.y + uy * 20 - ny * 8,
    tip.x - nx * 11,
    tip.y - ny * 11,
  ]).fill({ color: lit > 0.02 ? T.ld : mix(T.mute, T.ink, 0.4) }); // the head slider
  disc(g, px, py, 24, { fill: drives.metalHi(T), stroke: T.line, lw: 4 });
  disc(g, px, py, 8, { fill: drives.metal(T), stroke: T.line, lw: 2 });
}

function led({ g, T }: Pen, [x, y]: Point, { led: lit }: DriveLiveState): void {
  const on = lit > 0.02;
  if (on) {
    g.circle(x, y, 34).fill({ color: T.ld, alpha: 0.3 * lit });
  }
  g.circle(x, y, 15)
    .fill({ color: on ? T.ld : mix(T.ld, T.bg, 0.8), alpha: on ? 0.4 + 0.6 * lit : 0.7 })
    .stroke({ width: 4, color: T.line, alpha: 0.8 });
}

/** Where the activity LED sits on a drive of body `b`. */
const LED_AT: Record<drives.DriveKind, (b: boardLayout.Rect) => Point> = {
  hdd: (b) => [b.x + b.w - 36, b.y + b.h - 78],
  'ssd-sata': (b) => [b.x + b.w - 44, b.y + b.h - 44],
  'ssd-nvme': (b) => [b.x + b.w - 130, b.y + b.h / 2],
};

/** A burnt drive: darkened, with a red cross. */
function burntCross({ g, T }: Pen, b: boardLayout.Rect): void {
  box(g, b.x, b.y, b.w, b.h, 18, { fill: T.bg, fa: 0.6 });
  g.moveTo(b.x + b.w * 0.2, b.y + b.h * 0.2)
    .lineTo(b.x + b.w * 0.8, b.y + b.h * 0.8)
    .moveTo(b.x + b.w * 0.8, b.y + b.h * 0.2)
    .lineTo(b.x + b.w * 0.2, b.y + b.h * 0.8);
  g.stroke({ width: 16, color: T.bad, alpha: 0.85, cap: 'round' });
}

/** The moving parts and LEDs, drawn on a cleared Graphics (world coordinates). */
export function drawDriveLive(g: Graphics, T: Theme, { kind, slot, state }: LiveDrive): void {
  g.clear();
  // a SATA drive is drawn in design coordinates from its cell's corner, scaled to the cell; the M.2 stick in world coordinates
  const sata = kind !== 'ssd-nvme',
    cell = sata ? drives.slotRect(slot) : null;
  g.position.set(cell?.x ?? 0, cell?.y ?? 0);
  g.scale.set(sata ? drives.driveScale() : 1);
  const b = sata ? drives.bodyLocal(kind) : drives.driveBody(kind, slot),
    pen: Pen = { g, T };
  if (kind === 'hdd') {
    platter(pen, [b.x + 235, b.y + 222], state.spin);
    headArm(pen, b, state);
  }
  led(pen, LED_AT[kind](b), state);
  if (state.burnt) {
    burntCross(pen, b);
  }
}
