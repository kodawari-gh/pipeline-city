/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
import { Container, Graphics } from 'pixi.js';
import * as layout from './layout/layout';
import { box, lgrad, mix } from '@/core/render/ink';
import * as caseProps from '../../room/render/desk/props/case';
import { fitting, metals, screw } from './coolerHardware';
import * as frames from './radiatorFrame';
import type { Theme } from '@/core/render/theme';

/** What the radiator's drawing steps share: where to draw, its frame and the core's two faces across it. */
interface Sketch {
  T: Theme;
  g: Graphics;
  fr: frames.Frame;
  v0: number;
  v1: number;
}

/** A path from the frame point `from` to `to` (each u, v). */
function frameLine({ g, fr }: Sketch, from: frames.Pt, to: frames.Pt): void {
  const a = fr.P(...from),
    b = fr.P(...to);
  g.moveTo(a[0], a[1]).lineTo(b[0], b[1]);
}

/** The core: fin edges as a ladder across it, a lit edge along the face toward the fans (a finer ladder the bigger the grade). */
function drawCore(s: Sketch, grade: 1 | 2 | 3): void {
  const { T, g, fr, v0, v1 } = s,
    { L } = fr,
    m = metals(T);
  const core = fr.rect([0, v0], [L, v1 - v0]);
  g.roundRect(core.x, core.y, core.w, core.h, 10)
    .fill(lgrad(m.hi, m.lo))
    .stroke({ width: 5, color: mix(T.line, m.metal, 0.5) });
  const pitch = frames.FIN_PITCH[frames.GRADE_INDEX[grade]];
  for (let u = 14; u < L - 10; u += pitch) {
    frameLine(s, [u, v0 + 10], [u, v1 - 10]);
  }
  g.stroke({ width: 8, color: '#000000', alpha: 0.32 });
  for (let u = 14; u < L - 10; u += pitch) {
    frameLine(s, [u + 5, v0 + 10], [u + 5, v1 - 10]);
  }
  g.stroke({ width: 2, color: '#ffffff', alpha: 0.16 });
  const lit = fr.rect([8, v0 + 4], [L - 16, 5]);
  g.rect(lit.x, lit.y, lit.w, lit.h).fill({ color: '#ffffff', alpha: 0.16 });
}

function drawTanks(s: Sketch): void {
  const { T, g, fr, v0, v1 } = s,
    { TANK } = frames,
    m = metals(T);
  for (const first of [true, false]) {
    const u0 = first ? -TANK : fr.L,
      tk = fr.rect([u0, v0 - 10], [TANK, v1 - v0 + 20]);
    g.roundRect(tk.x, tk.y, tk.w, tk.h, 26)
      .fill(lgrad(m.hi, m.lo, { to: [0.4, 1] }))
      .stroke({ width: 6, color: mix(T.line, m.metal, 0.5) });
    const sh = fr.rect([u0 + 22, v0 - 2], [TANK - 44, 6]);
    g.rect(sh.x, sh.y, sh.w, sh.h).fill({ color: '#ffffff', alpha: 0.18 });
    const gu = first ? u0 + TANK - 24 : u0 + 24;
    frameLine(s, [gu, v0 + 8], [gu, v1 - 8]);
    g.stroke({ width: 6, color: '#000000', alpha: 0.3 });
  }
}

/** The barbs on the inboard face of the tank the tubes come to. */
function addBarbs(root: Container, T: Theme, f: frames.RadiatorFit): void {
  const ports = frames.radiatorPorts(f);
  for (const b of ports.base) {
    const fg = new Graphics();
    fg.position.set(b[0], b[1]);
    fg.rotation = Math.atan2(-ports.inward[0], ports.inward[1]); // the collar is drawn pointing south; turn it to point inboard
    fitting(fg, T, { x: 0, y: 0, dir: 1 });
    root.addChild(fg);
  }
}

/**
 * A radiator seen edge-on, bolted along a side of the case inboard of that side's fans (`radiatorCore`): the finned core under the fans, an end
 * tank past them at each end (the one nearer the pump with the two barbs the tubes plug into, the far one with the fill plug). The fans stay at
 * their mounts: `fans` are the live blade strips of the `count` mounts it spans (the case draws their frames).
 */
export function radiatorArt(
  T: Theme,
  f: frames.RadiatorFit,
  { grade = 2, count = 1 }: { grade?: 1 | 2 | 3; count?: number } = {},
): { root: Container; fans: caseProps.EdgeFan[] } {
  const root = new Container(),
    g = new Graphics();
  root.addChild(g);
  const fr = frames.frameOf(f.mount, f.end),
    { L, S } = fr,
    { v0, v1 } = frames.radiatorCore(f),
    sketch: Sketch = { T, g, fr, v0, v1 };
  const body = fr.rect([-frames.TANK, v0], [L + 2 * frames.TANK, v1 - v0]);
  box(g, body.x + 14, body.y + 20, body.w, body.h, 30, { fill: '#000000', fa: 0.3 });
  drawCore(sketch, grade);
  drawTanks(sketch);
  const strips = frames.radiatorFanUs(L, count).map((u) => fr.rect([u, 0], [Math.min(layout.FAN_LEN, L), S]));
  const fill = fr.P(L + frames.TANK / 2, v1 - 60);
  screw(g, T, { x: fill[0], y: fill[1], r: 20 }); // the fill port
  addBarbs(root, T, f);
  return { root, fans: strips.map((r) => new caseProps.EdgeFan(r, T)) };
}
