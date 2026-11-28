import type { Graphics } from 'pixi.js';
import * as cpuplan from '../core/cpuplan';
import type { Theme } from '@/core/render/theme';
import type { CpuSpec } from '@/features/board/sim/specs';
import { cpuPlan } from '../core/cpuplans';
import * as blockart from './blockart';
import { hasSymbol } from './glyphgeom';
import { cellRects } from './plangeom';
import * as planpaint from './planpaint';

export { isTall } from './glyphgeom';
export { cellRects, LANE_GAP, laneLines, offsetPts, type PlanBlock } from './plangeom';
export { planFar, planNear, type DieArt, type PlanStyle } from './planpaint';

// The static art of a CPU die, drawn from a `CpuPlan` (docs/DIE.md): macro blocks with rim lines, dense cell arrays, trace bundles
// ending in solder pads, bond pads on the edge. Two parts so the far view stays cheap:
//   `dieFar`  blocks, stage frames and bond pads, baked with the device (the part of the die seen from far out);
//   `dieNear` traces, cell arrays, names (a `DieArt`), shown by zoom in the die view (dieview.ts).

type Key = 'alu' | 'mul' | 'ld' | 'st' | 'br' | 'bad' | 'mute';
type Side = 'N' | 'S' | 'E' | 'W';

/** The accent of each block kind (the theme token it is drawn with). */
const KIND_COLOR: Record<cpuplan.BlockKind, Key> = {
  power: 'ld',
  thermal: 'br',
  mc: 'ld',
  pcie: 'alu',
  clock: 'mute',
  usb: 'st',
  display: 'st',
  intc: 'br',
  timer: 'ld',
  mpu: 'mul',
  fabric: 'ld',
  stage: 'mute',
  latch: 'mute',
  pc: 'alu',
  pcadd: 'alu',
  nextpc: 'alu',
  fetch: 'alu',
  port: 'ld',
  icache: 'ld',
  predictor: 'br',
  queue: 'alu',
  imm: 'alu',
  decode: 'alu',
  bundle: 'mul',
  hazard: 'br',
  control: 'br',
  regfile: 'st',
  alu: 'alu',
  mul: 'mul',
  branch: 'br',
  forward: 'st',
  mmio: 'ld',
  lsu: 'ld',
  wb: 'alu',
  dcache: 'ld',
  l2: 'ld',
  tlb: 'st',
  rename: 'alu',
  rob: 'mul',
  sched: 'mul',
  resultbus: 'mul',
  ring: 'mul',
};
const LINK_COLOR: Record<cpuplan.LinkKind, Key> = {
  data: 'alu',
  control: 'mute',
  flush: 'bad',
  forward: 'st',
  wakeup: 'mul',
  irq: 'br',
  mem: 'ld',
  mmio: 'ld',
  power: 'ld',
};
/** Links drawn dashed: they carry an event, not a stream. */
const EVENT_LINK: ReadonlySet<cpuplan.LinkKind> = new Set<cpuplan.LinkKind>(['flush', 'forward', 'wakeup', 'irq']);
/** The die side each board-facing block's bond pads sit on. */
const PAD_SIDE: Partial<Record<cpuplan.BlockKind, Side>> = {
  power: 'N',
  thermal: 'N',
  mc: 'E',
  pcie: 'S',
  clock: 'S',
  usb: 'W',
  display: 'W',
};

/** How the CPU die is drawn. */
const CPU_STYLE: planpaint.PlanStyle<cpuplan.Block, cpuplan.Link> = {
  color: (T, b) => T[KIND_COLOR[b.kind]],
  linkColor: (T, l) => T[LINK_COLOR[l.kind]],
  dashed: (l) => EVENT_LINK.has(l.kind),
  frame: (b) => b.kind === 'stage',
  symbol: (b) => (hasSymbol(b) ? blockart.glyphArea(b) : null),
  draw: blockart.glyph,
  cells: cellRects,
};

/** The corner of the `k`th bond pad of a block on `side` of the die. */
function padAt(die: cpuplan.Rect, r: cpuplan.Rect, { side, k }: { side: Side; k: number }): cpuplan.Pt {
  const along = 10 + k * 12;
  const at: Record<Side, cpuplan.Pt> = {
    N: [r.x + along, die.y + 9],
    S: [r.x + along, die.y + die.h - 15],
    W: [die.x + 9, r.y + along],
    E: [die.x + die.w - 15, r.y + along],
  };
  return at[side];
}

/** Blocks, stage frames and bond pads: the far view of the die. */
export function dieFar(g: Graphics, T: Theme, plan: cpuplan.CpuPlan): void {
  for (const b of plan.blocks) {
    const side = PAD_SIDE[b.kind];
    if (b.zone !== 'edge' || side === undefined) {
      continue;
    }
    const r = b.rect;
    const n = Math.floor(((side === 'N' || side === 'S' ? r.w : r.h) - 20) / 12);
    for (let k = 0; k < n; k++) {
      const [x, y] = padAt(plan.die, r, { side, k });
      g.rect(x, y, 6, 6);
    }
    // oxlint-disable-next-line unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill
    g.fill({ color: T[KIND_COLOR[b.kind]], alpha: 0.8 });
  }
  planpaint.planFar(g, T, { blocks: plan.blocks, style: CPU_STYLE });
}

/** Traces, cell arrays and names of a CPU plan. */
export const dieNear = (T: Theme, plan: cpuplan.CpuPlan): planpaint.DieArt => planpaint.planNear(T, plan, CPU_STYLE);

/** The floorplan of a CPU spec (cached by its input). */
export const planOf = (spec: CpuSpec): cpuplan.CpuPlan =>
  cpuPlan(
    cpuplan.planInput(spec.engine, {
      ...(spec.mmu ? { tlbEntries: spec.mmu.tlb } : {}),
      ...(spec.cores !== undefined && spec.cores > 1 ? { cores: spec.cores } : {}),
    }),
  );
