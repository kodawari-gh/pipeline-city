import { specsOfKind } from '../../board/sim/specs';
import type { Pt } from '../../cpu/render/core/cpuplan';
import * as gpuplan from './plan/gpuplan';
import { DIE_GAP, gpuCells, GPU_DIE, GPU_MEM, gpuPlan as dieOf, maskParts } from './plan/gpuplans';
import type { Rect } from '../../board/render/layout/layout';
import { must } from '../sim/must';

// The floorplan of a graphics card (docs/GPU.md section 7), in card-local units: (0, 0) is the PCB's north-west corner. The die's insides come
// from `gpu/gpuplans.ts` (the same slicing layout and router as the CPU die) and are moved under the fans; this file lays the card round it
// (the shroud, the fans along the top edge) and gives the card view the rectangles it animates and the hover table the parts it hits. Like
// `cpuplan` for the die: the tooltip test enumerates the ids from here, so a part cannot be drawn without a description.

/** The PCB: a fan band over the dies, a margin all round, the host side and the power plugs at the ends. */
const SHROUD_X = 150,
  TAIL = 180,
  MARGIN = 12,
  FAN_Y = 4,
  FAN_H = 130,
  FAN_W = 900,
  DIE_Y = 138;
/** How far a card's north edge is above its slot's rail: a card hangs mostly below the rail, away from the CPU. */
export const CARD_TOP = 150;

/** The width of the two dies side by side (the layout space of a plan): the main die, the gap, the card memory. */
const dieSpan = (kind: gpuplan.GpuPlanInput['kind']): number => GPU_DIE[kind].w + DIE_GAP + GPU_MEM.w;

/** The microarchitecture of a card, from its spec. */
const kindOf = (s: ReturnType<typeof specsOfKind<'gpu'>>[number]): gpuplan.GpuPlanInput['kind'] =>
  gpuplan.gpuPlanInput(must(s.gpu, 'card spec')).kind;

/** Card size by the spec's `visual` key; the card hangs from its slot's rail (`CARD_TOP`): the fans over the dies, the main die as tall as the card. */
export const GPU_LEN: Record<string, number> = Object.fromEntries(
  specsOfKind('gpu').map((s) => [s.visual, dieSpan(kindOf(s)) + 2 * MARGIN + SHROUD_X + TAIL]),
);
export const GPU_H: Record<string, number> = Object.fromEntries(
  specsOfKind('gpu').map((s) => [s.visual, DIE_Y + GPU_DIE[kindOf(s)].h + MARGIN]),
);

/** A fan module seen edge-on, like the case fans (card-local rectangle, long side along x). */
type GpuFan = Rect;

/** One SM's vector registers on the card: `rows[r]` is register r's strip, `cols` lanes wide, the first lane `lane0`. */
interface RegSet {
  lane0: number;
  cols: number;
  rows: Rect[];
}

export interface GpuPlan {
  visual: string;
  lanes: number;
  banks: number;
  /** Card memory in bytes. */
  memBytes: number;
  /** The card's PCB. */
  w: number;
  h: number;
  /** The shroud over the die (its fins show through when the card is zoomed out), and the body inside it where the die lives (the die's rectangle). */
  shroud: Rect;
  body: Rect;
  fans: GpuFan[];
  /** The die's plan (die coordinates) and where its north-west corner is on the card. */
  die: gpuplan.GpuPlan;
  /** The main die and the memory die, card-local. */
  core: Rect;
  memory: Rect;
  origin: { x: number; y: number };
  /** Every block of the die, card-local: the hover table's parts (`id` is the plan's block id, `sm0.lanes` on a multi-SM card). */
  blocks: { id: string; kind: gpuplan.GpuBlock['kind']; rect: Rect; sm: number | undefined }[];
  /** The routed links, moved to card-local points. */
  links: { id: string; kind: gpuplan.GpuLinkKind; pts: Pt[]; lanes: number }[];
  /** PCIe link block, on the die's west edge. */
  link: Rect;
  /** Program counter and current instruction (SM 0's front end). */
  pc: Rect;
  /** The lane cells, lane 0 first, SM after SM (row-major in each). */
  laneCells: Rect[];
  lanesBlock: Rect;
  /** The execution mask: one bit per lane (all SMs), in the mask block of each SM. */
  mask: Rect;
  maskBits: Rect[];
  /** The mask stack (8 deep) of SM 0. */
  maskStack: Rect;
  maskSlots: Rect[];
  /** The vector registers of SM 0: `regRows[r]` is one register's strip, and every SM's in `regSets`. */
  regs: Rect;
  regRows: Rect[];
  regSets: RegSet[];
  /** Lanes of one SM, SM 0's decoder, and one cell per warp of every SM (none on the unpipelined unit). */
  perSm: number;
  decode: Rect;
  warpCells: { sm: number; warp: number; rect: Rect }[];
  /** The memory banks of SM 0, and the card memory. */
  bankBars: Rect[];
  mem: Rect;
}

const FALLBACK: gpuplan.GpuPlanInput = {
  kind: 'simd',
  sms: 1,
  warps: 1,
  lanes: 8,
  banks: 1,
  memBytes: 8192,
  lineWords: 1,
  l1Lines: 0,
  l2Lines: 0,
};

/** The plan input of a card, from its spec (so a new tier needs no change here). */
function gpuInputOf(visual: string): gpuplan.GpuPlanInput {
  const s = specsOfKind('gpu').find((x) => x.visual === visual);
  return s?.gpu ? gpuplan.gpuPlanInput(s.gpu) : FALLBACK;
}

/** Cooling fans a GPU shows along its top edge: one, two, three by tier. */
export const gpuFanCount = (visual: string): number => Number(/\d$/u.exec(visual)?.[0] ?? 1);

const cache = new Map<string, GpuPlan>();

/** `n` fans spaced evenly along the shroud. */
function fansOf(shroud: Rect, n: number): GpuFan[] {
  const cell = shroud.w / n,
    fw = Math.min(FAN_W, cell - 120);
  return Array.from({ length: n }, (_, k) => ({
    x: shroud.x + cell * (k + 0.5) - fw / 2,
    y: FAN_Y,
    w: fw,
    h: FAN_H,
  }));
}

type Die = GpuPlan['die'];
type Move = (r: Rect) => Rect;

const blockGetter =
  (die: Die) =>
  (id: string): gpuplan.GpuBlock =>
    must(
      die.blocks.find((b) => b.id === id),
      `block ${id}`,
    );

/** The eight register rows of an SM, from its register cells (`per` columns). */
const regRowsOf = (cells: Rect[], per: number): Rect[] =>
  Array.from({ length: 8 }, (_, r): Rect => {
    const a = must(cells[r * per], 'register cell'),
      z = must(cells[r * per + per - 1], 'register cell');
    return { x: a.x, y: a.y, w: z.x + z.w - a.x, h: a.h };
  });

interface SmInput {
  die: Die;
  sms: number;
  /** Lanes of one SM. */
  per: number;
  /** Die coordinates to card coordinates. */
  mv: Move;
}

/** The parts of the plan that come from the SMs: the cells of every SM, and the blocks of the first one. */
function smParts({ die, sms, per, mv }: SmInput) {
  const get = blockGetter(die);
  const laneCells: Rect[] = [],
    maskBits: Rect[] = [],
    regSets: RegSet[] = [],
    warpCells: GpuPlan['warpCells'] = [];
  for (let k = 0; k < sms; k++) {
    const p = sms > 1 ? `sm${k}.` : '';
    laneCells.push(...gpuCells(get(`${p}lanes`)).map((r) => mv(r)));
    maskBits.push(...maskParts(get(`${p}mask`).rect, per).bits.map((r) => mv(r)));
    const regCells = gpuCells(get(`${p}regs`));
    regSets.push({ lane0: k * per, cols: per, rows: regRowsOf(regCells, per).map((r) => mv(r)) });
    const wb = die.blocks.find((b) => b.id === `${p}warps`);
    if (wb) {
      for (const [warp, r] of gpuCells(wb).entries()) {
        warpCells.push({ sm: k, warp, rect: mv(r) });
      }
    }
  }
  return { laneCells, maskBits, regSets, warpCells, ...firstSm({ die, sms, per, mv }) };
}

function firstSm({ die, sms, per, mv }: SmInput) {
  const get = blockGetter(die),
    p = sms > 1 ? 'sm0.' : '';
  const m = maskParts(get(`${p}mask`).rect, per),
    banks = die.blocks.find((b) => b.id === `${p}banks`) ?? get(`${p}arb`);
  return {
    lanesBlock: mv(get(`${p}lanes`).rect),
    regs: mv(get(`${p}regs`).rect),
    mask: mv(m.strip),
    maskStack: mv(m.stack),
    maskSlots: m.slots.map((r) => mv(r)),
    pc: mv((die.blocks.find((b) => b.id === 'pc') ?? get(`${p}fetch`)).rect),
    bankBars: gpuCells(banks).map((r) => mv(r)),
  };
}

export function gpuPlan(visual: string): GpuPlan {
  const hit = cache.get(visual);
  if (hit) {
    return hit;
  }
  const input = gpuInputOf(visual),
    die = dieOf(input),
    { lanes, banks, memBytes } = input;
  const w = GPU_LEN[visual] ?? SHROUD_X + 2 * MARGIN + die.die.w + TAIL,
    h = GPU_H[visual] ?? DIE_Y + die.die.h + MARGIN;
  const shroud: Rect = { x: SHROUD_X, y: MARGIN, w: die.die.w + 2 * MARGIN, h: h - 2 * MARGIN };
  const fans = fansOf(shroud, gpuFanCount(visual));
  const origin = { x: SHROUD_X + MARGIN, y: DIE_Y },
    body: Rect = { x: origin.x, y: origin.y, w: die.die.w, h: die.die.h };
  const mv = (r: Rect): Rect => ({ x: r.x + origin.x, y: r.y + origin.y, w: r.w, h: r.h });
  const get = blockGetter(die);
  const per = lanes / input.sms;
  const sms = smParts({ die, sms: input.sms, per, mv });
  const plan: GpuPlan = {
    visual,
    lanes,
    banks,
    memBytes,
    w,
    h,
    shroud,
    body,
    fans,
    die,
    origin,
    core: mv(die.core),
    memory: mv(die.memory),
    blocks: die.blocks.map((b) => ({ id: b.id, kind: b.kind, rect: mv(b.rect), sm: b.sm })),
    links: die.links.map((l) => ({
      id: l.id,
      kind: l.kind,
      lanes: l.lanes,
      pts: l.pts.map((p): Pt => [p[0] + origin.x, p[1] + origin.y]),
    })),
    link: mv(get('pcie').rect),
    ...sms,
    regRows: must(sms.regSets[0], 'register set').rows,
    perSm: per,
    decode: mv(get(input.sms > 1 ? 'sm0.decode' : 'decode').rect),
    mem: mv(get('dram').rect),
  };
  cache.set(visual, plan);
  return plan;
}

/** A hoverable part: the id without its slot (`lane3`; the full id is `pcie1.lane3`), its card-local rectangle, and whether it is a part of the zoomed-in view (the fans are seen from afar). */
export interface GpuPart {
  id: string;
  rect: Rect;
  inner: boolean;
}

/** Every part with an id, most specific first (the first hit wins): the fans, a lane, a bank, a warp, the mask stack, then each block of the die by its plan id
 * (`pcie`, `fetch`, `regs`, `sm0.lanes`...), the SM frames, and the shroud last. */
export function gpuParts(p: GpuPlan): GpuPart[] {
  const out: GpuPart[] = [];
  for (const [k, f] of p.fans.entries()) {
    out.push({ id: `fan${k}`, rect: f, inner: false });
  }
  for (const [k, r] of p.laneCells.entries()) {
    out.push({ id: `lane${k}`, rect: r, inner: true });
  }
  for (const [k, r] of p.bankBars.entries()) {
    out.push({ id: `bank${k}`, rect: r, inner: true });
  }
  const per = p.warpCells.filter((w) => w.sm === 0).length;
  for (const w of p.warpCells) {
    out.push({ id: `warp${w.sm * per + w.warp}`, rect: w.rect, inner: true });
  }
  out.push({ id: 'maskstack', rect: p.maskStack, inner: true });
  for (const b of p.blocks.filter((x) => x.kind !== 'sm')) {
    out.push({ id: b.id, rect: b.rect, inner: true });
  }
  for (const b of p.blocks.filter((x) => x.kind === 'sm')) {
    out.push({ id: b.id, rect: b.rect, inner: true });
  }
  out.push({ id: 'fins', rect: p.shroud, inner: true });
  return out;
}

/** The ids of every part of a card in PCIe slot `slot` (`pcie0`..), for the hover table and its test. */
export const gpuIds = (visual: string, slot: string): string[] =>
  gpuParts(gpuPlan(visual)).map((x) => `${slot}.${x.id}`);

/** The card-local rectangle moved to board space, given the card's north-west corner. */
export const moveRect = (r: Rect, o: { x: number; y: number }): Rect => ({
  x: r.x + o.x,
  y: r.y + o.y,
  w: r.w,
  h: r.h,
});
