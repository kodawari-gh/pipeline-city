// The texts and small questions the parts of a core tile's wash share (diewash.ts, diewashpipe.ts).
import * as pixi from 'pixi.js';
import { MONO } from '@/core/render/ink';
import type { LodRect } from '@/core/render/lod/lod';
import type * as coretiles from '../core/coretiles';
import type { Label, Wash } from './diewashtypes';

export function addLabel(to: pixi.Container, l: Label): pixi.Text {
  const t = new pixi.Text({
    text: l.text,
    style: {
      fontFamily: MONO,
      fontSize: l.size,
      fontWeight: l.weight ?? '600',
      fill: l.color,
      ...(l.spacing === undefined ? {} : { letterSpacing: l.spacing }),
    },
    resolution: 2,
  });
  t.anchor.set(...l.anchor);
  t.position.set(l.x, l.y);
  to.addChild(t);
  return t;
}

export const untinted = (m: coretiles.TileModel): boolean => m.tint === null || m.tint === '';
export const asleep = (m: coretiles.TileModel): boolean => m.parked && untinted(m);

/** Size of the captions of the pipeline and of the rate bar. */
export const captionSize = (q: LodRect): number => Math.max(12, q.h * 0.042);

/** A caption of the picture, dimmed on a sleeping core. */
export function caption(wash: Wash, lead: coretiles.TileModel, l: Omit<Label, 'spacing' | 'weight'>): void {
  const t = addLabel(wash.texts, { ...l, spacing: 1 });
  if (asleep(lead)) {
    t.alpha = 0.5;
  }
}
