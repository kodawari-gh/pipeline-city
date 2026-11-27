/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
// The chipset on the board drawing (south-east of the CPU, on its SATA ports' rows): QFP legs; the better boards cover the package with a
// low heat sink. (The 3D builds the sink's body over these drawings: parts3d.ts `chipset`, whose plateau wears `pchPlateau`.)

import { box, disc, label, mix } from '@/core/render/ink';
import { legRects, shadow } from './boardParts';
import type { Scene } from './boardScene';
import * as layout from './layout/layout';
import { pchLedHousing } from './wiring/pchlive';

/** The chipset heat sink's raised plateau (Basic and up): a plain plate keeps a wide one, the faceted blocks a smaller one inside their facets. */
export const pchPlateau = (q: layout.Rect, tier: number): layout.Rect => {
  const i = tier >= 2 ? 92 : 56;
  return { x: q.x + i, y: q.y + i, w: q.w - 2 * i, h: q.h - 2 * i };
};
/** Where the chipset heat sink is held down: two fixings on a diagonal (push pins on the plain plate, spring screws on the faceted blocks). */
export const pchFixings = (q: layout.Rect, tier: number): [number, number][] => {
  const i = tier >= 2 ? 52 : 30;
  return [
    [q.x + i, q.y + i],
    [q.x + q.w - i, q.y + q.h - i],
  ];
};

/** The facets' outline: `q` with its corners cut `k` along each edge, drawn `i` inside it. */
function facets({ x, y, w, h }: layout.Rect, k: number, i: number): number[] {
  const e = x + w,
    s = y + h;
  return [
    x + k,
    y + i,
    e - k,
    y + i,
    e - i,
    y + k,
    e - i,
    s - k,
    e - k,
    s - i,
    x + k,
    s - i,
    x + i,
    s - k,
    x + i,
    y + k,
  ];
}

/** The bare package: a black moulded body, the pin-1 dimple and the ejector marks, the type laser-etched in pale grey. */
function barePackage({ g, P, labels }: Scene, q: layout.Rect): void {
  const cx = q.x + q.w / 2,
    cy = q.y + q.h / 2;
  box(g, q.x, q.y, q.w, q.h, 14, { fill: mix(P.dark, '#000000', 0.35), stroke: P.edge, lw: 4, sa: 0.8 });
  disc(g, q.x + 50, q.y + 50, 16, { fill: '#000000', fa: 0.45 });
  for (const [ex, ey] of [
    [q.x + q.w - 70, q.y + q.h - 70],
    [q.x + 70, q.y + q.h - 70],
  ] as const) {
    disc(g, ex, ey, 26, { fill: '#ffffff', fa: 0.03 });
  }
  labels.addChild(
    label('PCH-S1', cx, cy - 34, 52, P.silk, { anchor: [0.5, 0.5], a: 0.42 }),
    label('2026  K7', cx, cy + 34, 34, P.silk, { anchor: [0.5, 0.5], a: 0.32 }),
  );
}

/** The plateau (the 3D raises it): machined grooves on the plain plate, brushed streaks and a printed mark on the faceted ones. */
function plateau({ g, skin, tier }: Scene, q: layout.Rect): void {
  const pl = pchPlateau(q, tier),
    facet = tier >= 2;
  const top = skin.insert ?? mix(skin.sink, '#ffffff', 0.04);
  box(g, pl.x, pl.y, pl.w, pl.h, facet ? 16 : 10, { fill: top, stroke: '#000000', lw: 3, sa: 0.35 });
  if (facet) {
    const r = layout.rng(layout.BOARD_SEED + 31);
    for (let y = pl.y + 10; y < pl.y + pl.h - 8; y += 7) {
      g.moveTo(pl.x + 14 + r() * 30, y).lineTo(pl.x + pl.w - 14 - r() * 30, y);
    }
    g.stroke({ width: 2, color: '#ffffff', alpha: 0.07 });
    g.rect(pl.x + 30, pl.y + pl.h - 52, pl.w - 60, 6).fill({ color: '#000000', alpha: 0.35 });
  } else {
    for (let y = pl.y + 40; y < pl.y + pl.h - 30; y += 34) {
      g.moveTo(pl.x + 30, y).lineTo(pl.x + pl.w - 30, y);
    }
    g.stroke({ width: 6, color: '#000000', alpha: 0.5 });
  }
}

function fixings({ g, tier }: Scene, q: layout.Rect): void {
  for (const [sx, sy] of pchFixings(q, tier)) {
    if (tier >= 2) {
      disc(g, sx, sy, 20, { fill: '#9aa3ae', stroke: '#2a2e36', lw: 3 });
      g.moveTo(sx - 11, sy)
        .lineTo(sx + 11, sy)
        .moveTo(sx, sy - 11)
        .lineTo(sx, sy + 11)
        .stroke({ width: 4, color: '#2a2e36', alpha: 0.9 });
    } else {
      disc(g, sx, sy, 18, { fill: '#d9d4c7', stroke: '#8f8a7e', lw: 3 });
      g.moveTo(sx - 10, sy)
        .lineTo(sx + 10, sy)
        .stroke({ width: 4, color: '#8f8a7e' });
    }
  }
}

/** The heat sink: its plate covers the package (the 3D plate runs on over the legs, as a real one does); a flat black plate with
 * machined grooves and two push pins (Basic), a faceted block with a raised brushed plateau and two spring screws (Mainstream, Enthusiast). */
function heatSink(sc: Scene, q: layout.Rect): void {
  const { g, T, skin, tier } = sc;
  if (tier >= 2) {
    g.poly(facets(q, 70, 0))
      .fill({ color: skin.sink })
      .stroke({ width: 5, color: '#000000', alpha: 0.4, join: 'round' });
  } else {
    box(g, q.x, q.y, q.w, q.h, 22, { fill: skin.sink, stroke: '#000000', lw: 4, sa: 0.4 });
  }
  plateau(sc, q);
  fixings(sc, q);
  if (tier === 3) {
    // the top board's lit edge round the facets and the accent bar under the plateau
    const pl = pchPlateau(q, tier);
    g.poly(facets(q, 76, 6)).stroke({ width: 5, color: T.mul, alpha: 0.5, join: 'round' });
    g.rect(pl.x + 30, pl.y + pl.h + 18, pl.w - 60, 8).fill({ color: T.br, alpha: 0.6 });
  }
}

function sinkName({ P, labels, tier }: Scene, q: layout.Rect): void {
  const pl = pchPlateau(q, tier),
    big = tier >= 2;
  labels.addChild(
    label('PCH', pl.x + pl.w / 2, pl.y + pl.h / 2 - (big ? 16 : 0), big ? 84 : 70, big ? '#e8ebf0' : P.silk, {
      head: true,
      anchor: [0.5, 0.5],
      a: big ? 0.55 : 0.4,
    }),
  );
}

export function drawChipset(sc: Scene): void {
  const { g, P, tier } = sc;
  const q = sc.geo.chip;
  shadow(sc, q, { r: 26, off: 12, a: 0.3 });
  legRects(sc, q, { n: 0 });
  g.fill({ color: P.silkHi, alpha: 0.5 });
  if (tier === 0) {
    barePackage(sc, q);
  } else {
    heatSink(sc, q);
  }
  pchLedHousing(g, q); // (the activity LED lights in live.ts)
  if (tier >= 1) {
    sinkName(sc, q);
  }
}
