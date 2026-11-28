/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
import { Container, Graphics } from 'pixi.js';
import type { CpuSpec, RamSpec } from '../sim/specs';
import * as layout from './layout/layout';
import { box, label, mix } from '@/core/render/ink';
import { must } from '@/core/render/must';
import { dieFar, planOf } from '../../cpu/render/die/dieart';
import * as routes from './wiring/routes';
import type { Theme } from '@/core/render/theme';

// Static art for installed devices. Everything is drawn in world coordinates unless noted.
// Live effects (glow, fan spin, chips) are added by board.ts on top.

export interface Part {
  root: Container;
  /** Text labels, hidden when far out. */
  labels?: Container;
  /** A child that board.ts rotates for fans (kept above the baked far-LOD texture). */
  fan?: Container | undefined;
  /** A second fan the PSU spins in the case's rear wall (the PSU's exhaust). */
  rearFan?: Container | undefined;
  /** Static art that must stay above `fan` (e.g. the PSU grill). */
  over?: Container;
  /** Sub-rects (world coords) that can flash, e.g. DRAM chips. */
  chips?: layout.Rect[];
  /** A heat sink's fin rails and heat pipe as drawn (world coords), for the 3D view to stand up. */
  fins?: layout.Rect[];
  pipe?: layout.Rect;
}

/** The points of blade `b` of `ring.n`: root, the leading edge's two controls, the tip, the trailing edge's two controls. */
function bladePoints(
  b: number,
  ring: { n: number; r0: number; r1: number },
): Record<'p0' | 'c1' | 'c2' | 'p1' | 'c3' | 'c4', [number, number]> {
  const { n, r0, r1 } = ring;
  const a = (b / n) * Math.PI * 2;
  const c = Math.cos(a),
    s = Math.sin(a);
  const R = (x: number, y: number): [number, number] => [x * c - y * s, x * s + y * c];
  return {
    p0: R(r0, 0),
    c1: R(r1 * 0.5, -r1 * 0.38),
    c2: R(r1 * 0.9, -r1 * 0.3),
    p1: R(r1, -r1 * 0.02),
    c3: R(r1 * 0.85, r1 * 0.2),
    c4: R(r1 * 0.45, r1 * 0.2),
  };
}

/** Draw `ring.n` fan blades around the origin of `g` (blade length `r1`, root radius `r0`). */
export function blades(
  g: Graphics,
  ring: { n: number; r0: number; r1: number },
  paint: { fill: string; edge: string; edgeW: number },
): void {
  for (let b = 0; b < ring.n; b++) {
    const { p0, c1, c2, p1, c3, c4 } = bladePoints(b, ring);
    g.moveTo(...p0)
      .bezierCurveTo(...c1, ...c2, ...p1)
      .bezierCurveTo(...c3, ...c4, ...p0);
  }
  g.fill({ color: paint.fill });
  for (let b = 0; b < ring.n; b++) {
    const { p0, c1, c2, p1 } = bladePoints(b, ring);
    g.moveTo(...p0).bezierCurveTo(...c1, ...c2, ...p1);
  }
  g.stroke({ width: paint.edgeW, color: paint.edge, alpha: 0.6 });
}

// ---------------------------------------------------------------- CPU
/** The package's decoupling capacitors, in a ring between the pad rows and the die (the 3D stands them up where the art draws them). */
export function cpuCaps(): layout.Rect[] {
  const k = layout.PKG,
    cin = 84,
    cout = 98,
    out: layout.Rect[] = [];
  for (let x = k.x + 110; x <= k.x + k.w - 110; x += 46) {
    for (const y of [k.y + cin, k.y + k.h - cout]) {
      out.push({ x, y, w: 28, h: 14 });
    }
  }
  for (let y = k.y + 110; y <= k.y + k.h - 110; y += 46) {
    for (const x of [k.x + cin, k.x + k.w - cout]) {
      out.push({ x, y, w: 14, h: 28 });
    }
  }
  return out;
}

/** The theme colour a CPU's trim has, by its `visual` (else muted). */
const CPU_ACCENT: Partial<Record<string, 'st' | 'alu'>> = { 'cpu-inorder-fwd': 'st', 'cpu-inorder': 'alu' };

export function cpuArt(T: Theme, spec: CpuSpec): Part {
  const root = new Container(),
    labels = new Container();
  const g = new Graphics();
  root.addChild(g);
  const { PKG: k, DIE: d } = layout;
  const accent = T[CPU_ACCENT[spec.visual] ?? 'mute'];
  box(g, k.x, k.y, k.w, k.h, 70, { fill: T.sub, stroke: mix(T.line, accent, 0.5), lw: 7 });
  // pins: three rows around the edge
  for (let r = 0; r < 3; r++) {
    const o = 24 + r * 20;
    for (let x = k.x + 70; x <= k.x + k.w - 70; x += 20) {
      g.rect(x - 5, k.y + o - 5, 10, 10);
      g.rect(x - 5, k.y + k.h - o - 5, 10, 10);
    }
    for (let y = k.y + 70; y <= k.y + k.h - 70; y += 20) {
      g.rect(k.x + o - 5, y - 5, 10, 10);
      g.rect(k.x + k.w - o - 5, y - 5, 10, 10);
    }
  }
  g.fill({ color: T.pin, alpha: 0.85 });
  g.poly([k.x + 20, k.y + 20, k.x + 62, k.y + 20, k.x + 20, k.y + 62]).fill({ color: T.pin, alpha: 0.85 });
  // decoupling capacitors in a ring between the pad rows and the die, a pad at each end
  const caps = cpuCaps();
  for (const c of caps) {
    g.rect(c.x, c.y, c.w, c.h);
  }
  g.fill({ color: T.line });
  for (const c of caps) {
    if (c.w > c.h) {
      g.rect(c.x, c.y, 5, c.h);
      g.rect(c.x + c.w - 5, c.y, 5, c.h);
    } else {
      g.rect(c.x, c.y, c.w, 5);
      g.rect(c.x, c.y + c.h - 5, c.w, 5);
    }
  }
  g.fill({ color: T.pin });
  // die
  box(g, d.x, d.y, d.w, d.h, 10, { fill: T.die, stroke: accent, lw: 3 });
  // the floorplan of this CPU's architecture (docs/DIE.md): blocks, stage frames and bond pads, in the die's own frame drawn at `CPU_S`; the
  // detail is the die view's (dieview.ts)
  const fp = new Graphics();
  fp.scale.set(layout.CPU_S);
  root.addChild(fp);
  dieFar(fp, T, planOf(spec));
  labels.addChild(label(spec.name, k.x + 110, k.y + k.h - 116, 24, T.mute, { a: 0.75, weight: '700' }));
  root.addChild(labels);
  return { root, labels };
}

// ---------------------------------------------------------------- RAM
/**
 * A stick's trim by its `visual` (the 2D stripes): no tier colours, the tiers read by how premium they look. Plain on the bare sticks (SDR, the
 * server ECC sticks), stamped steel (DDR2), dark anodised fins (DDR3), polished silver on the light-bar sticks (DDR4, brightest on DDR5).
 */
const ramAccent = (T: Theme, visual: string): string =>
  (
    ({ 'dimm-fast': '#8d939c', 'dimm-ddr3': '#5b616c', 'dimm-lowlat': '#aeb4bd', 'dimm-ddr5': '#d6dbe2' }) as Record<
      string,
      string
    >
  )[visual] ?? T.line;

/** Each generation's key notch sits in a different place, so a stick fits only its own slot: the pin (of 24) where the pin row has its gap. */
export const ramNotch = (visual: string): number =>
  (
    ({
      'dimm-basic': 6,
      'dimm-fast': 8,
      'dimm-ddr3': 10,
      'dimm-lowlat': 12,
      'dimm-ecc': 12,
      'dimm-ddr5': 14,
      'dimm-ddr5ecc': 14,
    }) as Record<string, number>
  )[visual] ?? 12;

/** The DRAM chips of a stick, in its local frame (the 2D lays it flat, its pins down its west edge): two groups of four along it, the gap
 * between them for the ECC chip and the DDR5 power chip. The live memory map lands on these (memory/render/ramlayout.ts), the 3D's too. */
const RAM_CHIP_W = 116,
  RAM_CHIP_H = 230,
  RAM_CHIP_PITCH = 262;
export const ramChips = (): layout.Rect[] =>
  Array.from({ length: 8 }, (_, j) => ({
    x: 34,
    y: (j < 4 ? 80 : layout.DIMM_H - 80 - 4 * RAM_CHIP_PITCH + 32) + (j % 4) * RAM_CHIP_PITCH,
    w: RAM_CHIP_W,
    h: RAM_CHIP_H,
  }));
/** The middle of the gap between the stick's two groups of chips (the ECC chip, the DDR5 power chip). */
const ramGapY = (): number => {
  const c = ramChips();
  const above = must(c[3], 'ram chip'),
    below = must(c[4], 'ram chip');
  return (above.y + above.h + below.y) / 2;
};

/** A DIMM stick in local coordinates, laid flat with its gold fingers down its west edge (on its socket's pin column); the caller positions it at (DIMM_X(i), DIMM_Y(i)). */
export function ramArt(T: Theme, spec: RamSpec): Part {
  const root = new Container(),
    labels = new Container();
  const g = new Graphics();
  root.addChild(g);
  const accent = ramAccent(T, spec.visual),
    notch = ramNotch(spec.visual);
  const ddr5 = spec.visual === 'dimm-ddr5' || spec.visual === 'dimm-ddr5ecc';
  box(g, 0, 0, layout.DIMM_W, layout.DIMM_H, 10, { fill: T.sub, stroke: T.line, lw: 6 });
  box(g, 22, 40, 134, layout.DIMM_H - 80, 6, { fill: T.die, stroke: accent, lw: 5, sa: 0.9 });
  const chips = ramChips();
  for (const c of chips) {
    box(g, c.x, c.y, c.w, c.h, 8, { fill: T.tile, stroke: T.line, lw: 5 });
  }
  const gy = ramGapY();
  if (spec.ecc === true) {
    // the extra chip of an error-correcting stick: the parity bits, a chip of its own between the two groups
    box(g, 34, gy - 70, 116, 140, 6, { fill: T.tile, stroke: accent, lw: 4 });
    for (let k = 0; k < 8; k++) {
      g.rect(43 + k * 13, gy - 20, 8, 40).fill({ color: accent, alpha: 0.55 });
    }
  }
  if (spec.visual !== 'dimm-basic') {
    // heat spreader stripe on the faster sticks
    g.rect(22, 40, 10, layout.DIMM_H - 80).fill({ color: accent, alpha: 0.7 });
    g.rect(146, 40, 10, layout.DIMM_H - 80).fill({ color: accent, alpha: 0.7 });
  }
  if (ddr5) {
    // DDR5 carries its own power management chip on the stick
    box(g, 100, gy + (spec.ecc === true ? 80 : -11), 40, 22, 4, { fill: T.tile, stroke: accent, lw: 3 });
  }
  // the gold fingers down the west edge, the key notch where the generation puts it (a fraction of the way along, as on a real stick)
  const n = 96,
    step = (layout.DIMM_H - 140) / n,
    ny = Math.round((notch / 24) * n);
  for (let k = 0; k < n; k++) {
    if (k < ny - 1 || k > ny + 1) {
      g.rect(2, 70 + k * step, 16, step * 0.62);
    }
  }
  g.fill({ color: T.pin });
  // the maker's label strip across the north end
  g.rect(40, 14, 100, 14).fill({ color: accent, alpha: 0.9 });
  root.addChild(labels);
  return { root, labels, chips };
}

/** The square of the fan a board's sink can carry (`vrmSinkArt`'s bracket). */
export const sinkFanRect = (kind: 'vrm-sink' | 'ram-sink'): layout.Rect =>
  kind === 'ram-sink' ? layout.RAM_FAN : layout.VRM_FAN;

// (the cooler and the AIO's radiator are in cooler.ts; the sinks, the boxed PSU and the monitor are in sinkArt.ts, psuBoxArt.ts and monitorArt.ts)

// ---------------------------------------------------------------- PSU (below the board)
/** The PSU fan seen edge-on: a slab in the unit's bottom face (it draws air up from under the case). */
export const psuFanRect = (): layout.Rect => ({
  x: layout.PSU_UNIT.x + 300,
  y: layout.PSU_UNIT.y + layout.PSU_UNIT.h - 190,
  w: 2 * layout.PSU_FAN.r,
  h: 110,
});

// ---------------------------------------------------------------- cables (PSU to board, board to monitor)
export const ACCENT = (T: Theme, k: routes.Cable['kind']): string => {
  if (k === 'atx') {
    return T.ld;
  }
  if (k === 'cpu') {
    return T.alu;
  }
  return routes.isPcieKind(k) ? T.br : T.st;
};

export function plugRect(p: routes.Plug): layout.Rect {
  return p.dx === 0
    ? { x: p.x - p.w / 2, y: p.dy > 0 ? p.y : p.y - p.l, w: p.w, h: p.l }
    : { x: p.dx > 0 ? p.x : p.x - p.l, y: p.y - p.w / 2, w: p.l, h: p.w };
}
