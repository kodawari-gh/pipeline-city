// The insides of a graphics card and an AI card in 3D (docs/render/net.md "Inside the NIC and the router", the same peek): on the PCB's top face two lidded packages, the main die (the SMs or the
// matrix unit, the host link) and the card memory's die beside it, each a real chip (`nicChip`): a substrate, a block of silicon that wears its floorplan, a nickel lid that fades as the camera comes in over the
// shared band (`dieShow`). Round them the power stage's inductors and the decoupling capacitors. The plans are the 2D game's (`gpuplans.ts`, `npuplans.ts`), the two dies drawn at one scale and a gap between them.
import { Group } from 'three';
import type { RectLike } from '@/core/render/three/geometry';
import { DIE_FILL } from './chipdie3d';
import { mirror, nicChip } from './nicchip3d';
import type * as nicchip3dTypes from './nicchip3d';
import { accelCopper, accelLanes, POUR_CLEAR } from './accelcopper';
import type * as accelcopperTypes from './accelcopper';
import type { NicLanes } from './nicflow';
import { inductor, MM, passiveRow, passives } from './pcbkit3d';
import { maskTop } from './pcbmask3d';
import type * as pcbkit3dTypes from './pcbkit3d';
import { CU } from './niccopper';

export type AccelPart = 'core' | 'mem';

/** The main die's width in mm by card (a real GPU's is 14 to 21 mm, a small AI accelerator's about the same), and the memory die's (a GDDR chip's). */
const MAIN_MM: Record<string, number> = { 'gpu-1': 13, 'gpu-2': 16, 'gpu-3': 21, 'npu-1': 14, 'npu-2': 20 };
const MEM_MM = 10;
const FALLBACK_MM = 16;

/** The package's markings by card, over the lid. */
const MARK: Record<string, readonly string[]> = {
  'gpu-1': ['OCULA', 'OG108', 'SIMD'],
  'gpu-2': ['OCULA', 'OG116', 'WARP'],
  'gpu-3': ['OCULA', 'OG132', 'MULTI'],
  'npu-1': ['SYNAPTA', 'SN4x4', 'MAC'],
  'npu-2': ['SYNAPTA', 'SN8x8', 'MAC'],
};

interface AccelDie {
  part: AccelPart;
  /** The chip as `nicChip` built it (its rectangle in the mirrored frame). */
  chip: nicchip3dTypes.NicChip;
  /** The die's rectangle in layout (y down), the plan rectangle its floorplan covers (board space, as the live layer draws) and the face to put the live layer on. */
  rect: RectLike;
  plan: RectLike;
}

export interface AccelOut {
  dies: AccelDie[];
  /** Where the live layer of a die goes: the face (`DieFloor` made it) and its depth. */
  floors: { part: AccelPart; root: nicchip3dTypes.NicChip['die'] }[];
  /** The PCB's copper, painted under the mask, and its lit runs (`accelLanes`: the slot's receive lines, and the memory bus). */
  copper: accelcopperTypes.AccelCopper;
  lanes: NicLanes;
  /** The group the packages and the copper stand in (layout y negated): the lit copper's plane goes in it. */
  top: Group;
}

/** What a card tells the builder: where its main die stands (layout), how far its PCB reaches east, its slot's line, and the plans' rectangles in board space. */
export interface AccelSpec {
  visual: string;
  /** The main die's middle (layout), the PCB's west and east ends. */
  at: { x: number; y: number };
  x0: number;
  x1: number;
  /** The plan rectangles of the two dies (board space) and the floor (the die's art in a frame) for each. */
  plans: Record<AccelPart, RectLike>;
  floor: (part: AccelPart) => nicchip3dTypes.DieFloor;
  /** The slot (its band in the shared drawing of the lit copper), the finger tab (layout x of its bracket end, its length), the slot's line, the PCB's face (layout) and its mask's colours. */
  slot: number;
  tab: { x: number; w: number };
  y0: number;
  board: RectLike;
  mask: { mask: string; trace: string };
}

/** The packages and the power stage of a card, on the PCB's top face at depth `Z`, into `g` (a group in the lying card's frame). */
export function accelParts(g: Group, s: AccelSpec, Z: number): AccelOut {
  const top = new Group(),
    dies: AccelDie[] = [];
  g.add(top);
  const mainSide = (MAIN_MM[s.visual] ?? FALLBACK_MM) * MM,
    memSide = MEM_MM * MM;
  const stage = { top, s, Z };
  const core = placeDie(stage, 'core', { side: mainSide, cx: s.at.x, marks: MARK[s.visual] ?? ['CARD'] });
  const gap = 7 * MM,
    memX = Math.min(s.at.x + mainSide / DIE_FILL / 2 + gap + memSide / DIE_FILL / 2, s.x1 - 8 * MM - memSide / 2);
  const mem = placeDie(stage, 'mem', { side: memSide, cx: memX, marks: ['GDDR', 'MEM'] });
  dies.push(core, mem);
  // the power stage: a block of inductors west of the main die, in two rows, and the decoupling rows along the dies' north and south edges
  const coils = powerStage(stage, core.rect);
  const caps = [
    ...decoupling(core.rect, Math.max(4, Math.floor(core.rect.w / (1.6 * MM)) - 2)),
    ...decoupling(mem.rect, Math.max(3, Math.floor(mem.rect.w / (1.6 * MM)) - 2)),
  ];
  passives(top, caps, Z);
  // the copper under the mask on the PCB's face: the slot's receive pairs, the memory bus, the power runs, a ground pour round them
  const copper = accelCopper({ tab: s.tab, y0: s.y0, core: core.rect, mem: mem.rect, inductors: coils });
  top.add(boardMask(stage, copper, dies));
  return {
    dies,
    floors: dies.map((d) => ({ part: d.part, root: d.chip.die })),
    copper,
    lanes: accelLanes(copper, s.slot, s.board.x),
    top,
  };
}

/** What the card's helpers build into: the group, the card and the PCB's face depth. */
interface Stage {
  top: Group;
  s: AccelSpec;
  Z: number;
}

/** One package: its die `side` wide, centred at layout x `cx` on the card's line. */
function placeDie(
  { top, s, Z }: Stage,
  part: AccelPart,
  { side, cx, marks }: { side: number; cx: number; marks: readonly string[] },
): AccelDie {
  const plan = s.plans[part],
    dh = (plan.h / plan.w) * side,
    k = 1 / DIE_FILL;
  const pkgRect = { x: cx - (side * k) / 2, y: s.at.y - (dh * k) / 2, w: side * k, h: dh * k };
  const chip = nicChip(top, mirror(pkgRect), {
    qfn: false,
    zu: Z,
    mark: marks,
    U: mirror,
    plan,
    floor: s.floor(part),
    die: side,
  });
  return { part, chip, rect: mirror(chip.rect), plan };
}

/** The inductors west of the main die, in two rows. */
function powerStage({ top, s, Z }: Stage, core: RectLike): RectLike[] {
  const west = core.x - 0.03 * core.w - 6 * MM,
    ph = 5 * MM,
    rows = [s.at.y - 4 * MM, s.at.y + 4 * MM],
    coils: RectLike[] = [];
  for (const y of rows) {
    for (let k = 0; k < 3; k++) {
      const x = west - k * 7 * MM;
      if (x - ph > s.x0 + 6 * MM) {
        const r = { x: x - ph / 2, y: y - ph / 2, w: ph, h: ph };
        coils.push(r);
        inductor(top, r, { z: Z, h: 2 * MM, value: k % 2 ? '1R0' : 'R47' });
      }
    }
  }
  return coils;
}

/** The two rows of `n` capacitors along a die's north and south edges. */
function decoupling(r: RectLike, n: number): pcbkit3dTypes.Passive[] {
  const step = 1.6 * MM;
  return [r.y - 2.4 * MM, r.y + r.h + 2.4 * MM].flatMap((y) =>
    passiveRow({ x: r.x + (r.w - (n - 1) * step) / 2, y, n, step, pkg: '0603' }),
  );
}

/** The PCB's face: its mask, silk and the copper under it. */
function boardMask(
  { s, Z }: Stage,
  copper: accelcopperTypes.AccelCopper,
  dies: AccelDie[],
): ReturnType<typeof maskTop> {
  const b = s.board,
    ref = (MARK[s.visual] ?? ['CARD']).slice(0, 2).join(' ');
  return maskTop(
    `accel-top:${s.visual}:${s.slot}`,
    { r: b, z: Z, px: 24 },
    {
      ...s.mask,
      seed: 0,
      parts: [],
      text: [
        { x: b.x + 3 * MM, y: b.y + 3 * MM, s: `${ref} REV A`, mm: 1.6 },
        { x: b.x + 3 * MM, y: b.y + 5.6 * MM, s: 'PCIE X16', mm: 1.2 },
      ],
      copper: {
        traces: copper.traces.map((t) => ({ pts: t.pts, w: t.w })),
        vias: [],
        via: CU.via,
        drill: CU.drill,
        ring: CU.via,
        hole: CU.drill,
        keep: dies.map((d) => d.rect),
        pour: { clear: POUR_CLEAR, edge: CU.edge, round: 0 },
      },
    },
  );
}
