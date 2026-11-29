/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
// A hard disk's platter (`diskdie.ts` re-exports it): its tracks, its servo wedges and its hub. The plan is pure data (`platterPlan`); `platterArt`
// draws it. Tested in diskdie.test.ts.
import { Container, Graphics } from 'pixi.js';
import { mix } from '@/core/render/ink';
import type { Theme } from '@/core/render/theme';
import { accentOf } from './diskart';

export const PLATTER = { w: 200, h: 200, R: 100 } as const;

const CX = PLATTER.w / 2,
  CY = PLATTER.h / 2;

export interface PlatterPlan {
  R: number;
  hub: number;
  clamp: number;
  tracks: number;
  sectors: number;
  band: [number, number];
}

/** The platter's plan in its own units (`PLATTER`): the data band between two radii, the tracks in it, the servo wedges across it, the hub and its clamp ring. */
export function platterPlan(): PlatterPlan {
  const { R } = PLATTER;
  return { R, hub: R * 0.16, clamp: R * 0.3, tracks: 28, sectors: 24, band: [R * 0.36, R * 0.97] };
}

/** The servo wedges: curved a little, as the arm swings. */
function drawWedges(T: Theme, g: Graphics, p: PlatterPlan): void {
  for (let s = 0; s < p.sectors; s++) {
    const a = (s / p.sectors) * Math.PI * 2 - Math.PI / 2;
    g.moveTo(CX + Math.cos(a) * p.band[0], CY + Math.sin(a) * p.band[0]);
    for (let k = 1; k <= 6; k++) {
      const r = p.band[0] + ((p.band[1] - p.band[0]) * k) / 6,
        b = a + 0.05 * (k / 6);
      g.lineTo(CX + Math.cos(b) * r, CY + Math.sin(b) * r);
    }
    g.stroke({ width: 0.55, color: T.ink, alpha: 0.18 });
  }
}

/** The platter: a dark disc with a lighter rim, its tracks as fine rings, its servo wedges, a sheen across it, the hub clamped at the middle. */
export function platterArt(T: Theme): Container {
  const p = platterPlan(),
    root = new Container(),
    g = new Graphics(),
    accent = accentOf(T, 'hdd');
  root.addChild(g);
  g.circle(CX, CY, p.R)
    .fill({ color: mix(T.die, '#000000', 0.4) })
    .stroke({ width: 1.4, color: mix(T.line, accent, 0.7) });
  g.circle(CX, CY, p.R * 0.985).stroke({ width: 0.6, color: '#ffffff', alpha: 0.18 });
  // the tracks, the outer ones a little brighter
  for (let i = 0; i < p.tracks; i++) {
    const r = p.band[1] - ((p.band[1] - p.band[0]) * i) / (p.tracks - 1);
    g.circle(CX, CY, r).stroke({ width: 0.45, color: accent, alpha: i % 4 === 0 ? 0.34 : 0.15 });
  }
  drawWedges(T, g, p);
  // the parking zone and the landing ring, inside the data band
  g.circle(CX, CY, p.band[0] - 3).stroke({ width: 0.8, color: accent, alpha: 0.5 });
  for (let k = 0; k < 2; k++) {
    const a0 = k * Math.PI + 0.5;
    g.moveTo(CX, CY)
      .arc(CX, CY, p.R * 0.97, a0 - 0.24, a0 + 0.24)
      .closePath()
      .fill({ color: '#ffffff', alpha: 0.06 });
  }
  g.circle(CX, CY, p.clamp)
    .fill({ color: mix(T.die, T.ink, 0.22) })
    .stroke({ width: 1, color: accent, alpha: 0.8 });
  for (let k = 0; k < 6; k++) {
    g.circle(
      CX + Math.cos((k / 6) * Math.PI * 2) * p.clamp * 0.72,
      CY + Math.sin((k / 6) * Math.PI * 2) * p.clamp * 0.72,
      1.6,
    ).fill({ color: mix(T.die, '#000000', 0.5) });
  }
  g.circle(CX, CY, p.hub)
    .fill({ color: mix(T.die, T.ink, 0.4) })
    .stroke({ width: 0.8, color: T.ink, alpha: 0.5 });
  return root;
}
