/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
import type { Container, Graphics } from 'pixi.js';
import { box, disc, label, mix } from '@/core/render/ink';
import type * as layout from './layout/layout';
import * as pins from './layout/pins';
import type { Palette, Theme } from '@/core/render/theme';

// Drawers for the static components of a motherboard. Everything draws in world coordinates onto one Graphics (`Ctx.g`), the text goes
// to `Ctx.labels` (hidden when zoomed out). Passive parts use the palette (mixed toward the board colour), nothing here glows: the live
// layer lights the buses from the same rects. This file: the shared context, shadows, pads, holes and chips; the passive parts and
// regulator phases are in passiveParts.ts, the connectors in connectorParts.ts.

export interface Ctx {
  g: Graphics;
  labels: Container;
  T: Theme;
  P: Palette;
  tier: number;
  /** Told about every part a drawer could stand up in 3D (the 3D view builds them from it; the 2D board leaves it unset). */
  solid?: (s: Solid) => void;
}

/** A part as the drawing placed it (world units, its centre), for the 3D view: a capacitor can, an SMD passive, a chip leg, a header pin, a choke, a power stage. */
export type Solid =
  | { kind: 'cap'; x: number; y: number; r: number }
  | { kind: 'smd' | 'choke' | 'stage'; x: number; y: number; w: number; h: number }
  | {
      kind: 'leg';
      x: number;
      y: number;
      w: number;
      h: number;
      /** The chip's side it leaves from (its point is on that edge). */ side: 'n' | 's' | 'w' | 'e';
    }
  | { kind: 'pin' | 'lga'; x: number; y: number; s: number }
  | { kind: 'screw'; x: number; y: number; r: number };

/** A soft drop shadow under a part that stands off the board: `r` the corner radius, `off` how far it stands, `a` its strength. */
export function shadow(c: Ctx, area: layout.Rect, o: { r: number; off?: number; a?: number }): void {
  const { x, y, w, h } = area,
    { r, off = 12, a = 0.28 } = o;
  const k = 1,
    s = off * 0.9;
  box(c.g, x + off * 0.6 - s, y + off * 1.1 - s, w + 2 * s, h + 2 * s, r + s, { fill: '#000000', fa: a * 0.4 * k }); // the soft penumbra
  box(c.g, x + off, y + off * 1.3, w, h, r, { fill: '#000000', fa: a * k }); // the tight core
}

/** Queue pads (small rects centred on the points) in the colour of the palette's plated copper. */
export function padsAt(
  c: Ctx,
  pts: [number, number][],
  pad: { w: number; h: number; a?: number; color?: string },
): void {
  const { w, h, a = 0.85, color } = pad;
  for (const [x, y] of pts) {
    c.g.rect(x - w / 2, y - h / 2, w, h);
  }
  c.g.fill({ color: color ?? c.P.via, alpha: a });
}

/** A mounting hole with its screw: a copper-ringed pad, the washer, a pan head with a cross slot (it threads into the case's standoff below). */
export function hole(c: Ctx, at: { x: number; y: number }, r = 74): void {
  const { g, P } = c,
    { x, y } = at;
  c.solid?.({ kind: 'screw', x, y, r });
  disc(g, x, y, r + 34, { fill: P.board }); // the keepout: bare board round the screw, whatever was drawn under it
  disc(g, x, y, r, { fill: P.panel, stroke: P.edge, lw: 8 });
  disc(g, x, y, r + 26, { stroke: P.silk, lw: 4, sa: 0.35 });
  const head = mix(P.panel, '#ffffff', 0.3),
    rim = mix(P.edge, '#ffffff', 0.25);
  disc(g, x + 4, y + 7, r * 0.78, { fill: '#000000', fa: 0.35 }); // its shadow
  disc(g, x, y, r * 0.78, { fill: mix(P.panel, '#ffffff', 0.16), stroke: rim, lw: 3, sa: 0.8 }); // the washer
  disc(g, x, y, r * 0.58, { fill: head, stroke: rim, lw: 3, sa: 0.9 }); // the head
  const k = r * 0.36;
  g.moveTo(x - k, y)
    .lineTo(x + k, y)
    .moveTo(x, y - k)
    .lineTo(x, y + k)
    .stroke({ width: 8, color: P.dark, alpha: 0.85, cap: 'round' }); // the cross slot
  g.moveTo(x + Math.cos(3.6) * r * 0.46, y + Math.sin(3.6) * r * 0.46)
    .arc(x, y, r * 0.46, 3.6, 5)
    .stroke({ width: 4, color: '#ffffff', alpha: 0.35 }); // a highlight
}

/** A cooler's mounting hole: a bare plated ring round the drill, a printed circle round it (the backplate's standoff threads through; `cooler3d.ts`). */
export function coolerHole(c: Ctx, at: { x: number; y: number }, size: { r: number; ring: number }): void {
  const { g, P } = c,
    { x, y } = at,
    { r, ring } = size;
  disc(g, x, y, ring + 6, { fill: P.board });
  disc(g, x, y, ring, { fill: mix(P.via, '#c9a65a', 0.5), stroke: P.edge, lw: 4, sa: 0.6 });
  disc(g, x, y, r, { fill: '#05070b' });
  g.moveTo(x + Math.cos(3.7) * r, y + Math.sin(3.7) * r)
    .arc(x, y, r, 3.7, 5.2)
    .stroke({ width: 3, color: '#ffffff', alpha: 0.18 }); // the drill's lit wall
}

/** A square-ish IC with `legs` legs on every side (centred, `pitch` apart: the same positions `legAt` gives the router), a pin-1 dot and an optional label. */
export function chip(
  c: Ctx,
  r: layout.Rect,
  o: {
    legs?: number;
    pitch?: number;
    text?: string;
    size?: number;
    tone?: string;
    accent?: string;
    round?: number;
  } = {},
): void {
  const { g, P, T } = c;
  const legs = o.legs ?? 6,
    pitch = o.pitch ?? Math.min(r.w, r.h) / (legs + 1);
  const tone = o.tone ?? P.dark;
  shadow(c, r, { r: 8, off: 8, a: 0.3 });
  legRects(c, r, { n: legs, pitch });
  g.fill({ color: P.silkHi, alpha: 0.55 });
  box(g, r.x, r.y, r.w, r.h, o.round ?? 8, {
    fill: tone,
    stroke: o.accent ?? P.edge,
    lw: 4,
    sa: o.accent !== undefined && o.accent !== '' ? 0.55 : 0.9,
  });
  g.rect(r.x + 6, r.y + 6, r.w - 12, 5).fill({ color: '#ffffff', alpha: 0.07 });
  disc(g, r.x + 22, r.y + 22, 8, { fill: P.silk, fa: 0.5 });
  if (o.text !== undefined && o.text !== '') {
    c.labels.addChild(
      label(o.text, r.x + r.w / 2, r.y + r.h / 2, o.size ?? 44, o.accent ?? T.mul, {
        head: true,
        anchor: [0.5, 0.5],
        a: 0.6,
      }),
    );
  }
}

/** Queue the legs of a chip on all four sides (n each, or as many as fit when 0), at the pin-map positions; the caller fills. */
export function legRects(c: Ctx, r: layout.Rect, o: { n: number; pitch?: number }): void {
  const row = { n: o.n || undefined, pitch: o.pitch ?? pins.LEG_PITCH };
  for (const side of ['n', 's'] as const) {
    for (const [x, y] of pins.legsOf(r, side, row)) {
      c.g.rect(x - 5, y - 10, 10, 20);
      c.solid?.({ kind: 'leg', x, y, w: 10, h: 20, side });
    }
  }
  for (const side of ['w', 'e'] as const) {
    for (const [x, y] of pins.legsOf(r, side, row)) {
      c.g.rect(x - 10, y - 5, 20, 10);
      c.solid?.({ kind: 'leg', x, y, w: 20, h: 10, side });
    }
  }
}
