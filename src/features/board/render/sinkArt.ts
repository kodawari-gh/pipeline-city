/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
import { Container, Graphics } from 'pixi.js';
import * as layout from './layout/layout';
import { SINK_FAN, SINK_FAN_RIM } from './layout/boardlayout';
import { box, disc, mix } from '@/core/render/ink';
import * as devices from './devices';
import type { Theme } from '@/core/render/theme';

// The VRM and memory heatsinks (they bolt onto the board's MOSFET strip), in world coordinates.

const METAL = { base: '#3b4663', hi: '#56628a', lo: '#222a41' } as const;

/** Fins: long rails along the sink (east to west), stacked across it: many thin ones (passive), fewer thick ones (big). */
function finRails(g: Graphics, r: layout.Rect, big: boolean): layout.Rect[] {
  const n = big ? 5 : 7,
    pitch = (r.h - 30) / n,
    rail = pitch * (big ? 0.62 : 0.5);
  const fins: layout.Rect[] = Array.from({ length: n }, (_, k) => ({
    x: r.x + 16,
    y: r.y + 15 + k * pitch + (pitch - rail) / 2,
    w: r.w - 32,
    h: rail,
  }));
  for (const f of fins) {
    g.rect(f.x, f.y, f.w, f.h);
  }
  g.fill({ color: METAL.base });
  for (const f of fins) {
    g.rect(f.x, f.y, f.w, Math.max(3, rail * 0.3));
  }
  g.fill({ color: METAL.hi, alpha: 0.7 });
  return fins;
}

/** A heat pipe standing across the rails. */
function heatPipe(g: Graphics, T: Theme, r: layout.Rect): layout.Rect {
  const px = r.x + r.w * 0.3;
  g.moveTo(px, r.y + 8)
    .lineTo(px, r.y + r.h - 8)
    .stroke({ width: 22, color: T.pin, alpha: 0.85, cap: 'round' });
  g.moveTo(px - 5, r.y + 8)
    .lineTo(px - 5, r.y + r.h - 8)
    .stroke({ width: 6, color: '#ffffff', alpha: 0.3, cap: 'round' });
  return { x: px - 11, y: r.y + 8, w: 22, h: r.h - 16 };
}

/** The fan's housing: its square, the well's centre and radius, the rim's colour and the four screws. */
interface Housing {
  f: layout.Rect;
  cx: number;
  cy: number;
  R: number;
  edge: string;
  screwAt: (readonly [number, number])[];
}

function housingOf(T: Theme, r: layout.Rect, fanRect: layout.Rect | undefined): Housing {
  const f = fanRect ?? { x: r.x + r.w / 2 - SINK_FAN / 2, y: r.y + r.h / 2 - SINK_FAN / 2, w: SINK_FAN, h: SINK_FAN };
  const cx = f.x + f.w / 2,
    cy = f.y + f.h / 2;
  const corners = [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ] as const;
  return {
    f,
    cx,
    cy,
    R: f.w * 0.46,
    edge: mix(T.line, METAL.base, 0.5),
    screwAt: corners.map(([sx, sy]) => [cx + sx * f.w * 0.41, cy + sy * f.h * 0.41] as const),
  };
}

/** The cover with its round well, the fins the fan blows onto under it, and the screw holes. */
function drawHousing(g: Graphics, h: Housing): void {
  const { f, cx, cy, R, edge } = h,
    m = SINK_FAN_RIM;
  const H = { x: f.x - m, y: f.y - m, w: f.w + 2 * m, h: f.h + 2 * m };
  g.roundRect(H.x + 10, H.y + 16, H.w, H.h, 60).fill({ color: '#000000', alpha: 0.3 });
  g.roundRect(H.x, H.y, H.w, H.h, 60).fill(METAL.lo);
  disc(g, cx, cy, R, { fill: mix(METAL.lo, '#000000', 0.5) });
  // (the fins in the well, along the rails' channels)
  for (let k = 1; k < 18; k++) {
    const y = cy - R + (k * 2 * R) / 18,
      dx = Math.sqrt(R * R - (y - cy) ** 2) - 4;
    g.rect(cx - dx, y - 5, 2 * dx, 10);
  }
  g.fill({ color: METAL.base, alpha: 0.8 });
  g.roundRect(H.x, H.y, H.w, H.h, 60).fill(METAL.base).circle(cx, cy, R).cut();
  g.roundRect(H.x, H.y, H.w, H.h, 60).stroke({ width: 6, color: edge });
  g.circle(cx, cy, R).stroke({ width: 10, color: METAL.hi, alpha: 0.55 });
  for (const [x, y] of h.screwAt) {
    disc(g, x, y, 16, { fill: '#000000', fa: 0.55 });
  }
}

/**
 * The grille (drawn again over the fan's blades when one is fitted): four spokes to a round badge, a ring halfway (flat fills: the 3D sink
 * draws this art too, where there is no canvas for a gradient).
 */
function drawGrille(q: Graphics, h: Housing): void {
  const { cx, cy, R, edge } = h;
  for (const k of [1, 3, 5, 7]) {
    const a = (k * Math.PI) / 4;
    q.moveTo(cx + Math.cos(a) * R * 0.28, cy + Math.sin(a) * R * 0.28).lineTo(
      cx + Math.cos(a) * (R - 2),
      cy + Math.sin(a) * (R - 2),
    );
  }
  q.stroke({ width: 22, color: METAL.base });
  q.circle(cx, cy, R * 0.64).stroke({ width: 18, color: METAL.base });
  disc(q, cx, cy, R * 0.3, { fill: METAL.base, stroke: edge, lw: 6 });
  disc(q, cx, cy, R * 0.2, { fill: METAL.hi, fa: 0.6 });
}

/** The fan: its blades turn in the well; the grille and the fan's four screws through the cover stay still over them. */
function sinkFan(T: Theme, h: Housing): { fan: Container; over: Container } {
  const fan = new Container(),
    fg = new Graphics(),
    over = new Container(),
    og = new Graphics();
  fan.position.set(h.cx, h.cy);
  fan.addChild(fg);
  disc(fg, 0, 0, h.R, { fill: T.dot });
  devices.blades(fg, { n: 7, r0: h.R * 0.28, r1: h.R * 0.95 }, { fill: T.tile, edge: T.alu, edgeW: 4 });
  over.addChild(og);
  drawGrille(og, h);
  for (const [x, y] of h.screwAt) {
    disc(og, x, y, 20, { fill: METAL.hi, stroke: METAL.lo, lw: 5 });
  }
  return { fan, over };
}

/**
 * The three heatsinks over the VRM's power stages and chokes (visuals `vrm-sink-fins`, `vrm-sink-big`, `vrm-sink-fan`): thin passive fins, tall
 * fins with a heat pipe, and fins with a housing for a 40 mm fan over the fan's square (`fanRect`: the board's, else centred on the sink). The
 * housing is the sink's; the fan is a part of its own: `fan` (its blades, spun) and `over` (the housing's grille and the fan's screws over
 * them), shown only when one is fitted.
 */
export function vrmSinkArt(
  T: Theme,
  visual: string,
  at: { rect?: layout.Rect; fanRect?: layout.Rect | undefined } = {},
): devices.Part {
  const root = new Container();
  const g = new Graphics();
  root.addChild(g);
  const r = at.rect ?? layout.VRM_SINK,
    big = visual === 'vrm-sink-big';
  // base plate and drop shadow
  box(g, r.x + 8, r.y + 12, r.w, r.h, 18, { fill: '#000000', fa: 0.3 });
  box(g, r.x, r.y, r.w, r.h, 18, { fill: METAL.lo, stroke: mix(T.line, METAL.base, 0.5), lw: 6 });
  const fins = finRails(g, r, big);
  const pipe = big ? heatPipe(g, T, r) : undefined;
  if (visual !== 'vrm-sink-fan') {
    return { root, fins, ...(pipe ? { pipe } : {}) };
  }
  // the fan's housing, one casting with the sink over the fan's square: a cover with a round grille
  const h = housingOf(T, r, at.fanRect);
  drawHousing(g, h);
  drawGrille(g, h);
  return { root, ...sinkFan(T, h), fins };
}
