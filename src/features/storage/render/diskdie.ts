/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
// The dies inside a drive's chips and its platter, as the 3D drives show them (docs/render/live.md "Drives"): the same blocks the 2D cutaway names (`diskfloor.ts`), now each on the chip that
// holds them. A flash drive's controller die carries the host interface, the cores that run the flash translation layer, the queues (NVMe), the ECC engine, the DRAM controller and
// one engine per channel (`ARCH`); a NAND package holds its dies (`disknand.ts`); the cache DRAM is a DRAM die (`ramdie.ts`). A hard disk's platter is in `diskplatter.ts`.
// The plans are pure data (`ctrlDiePlan`, `nandDiePlan`, `platterPlan`); the `*Art` functions draw them in the die's style (the CPU die's tints and rim lines). Tested in diskdie.test.ts.
import { Container, Graphics } from 'pixi.js';
import { label, mix } from '@/core/render/ink';
import type { Theme } from '@/core/render/theme';
import { accentOf } from './diskart';
import * as base from './diskbase';
import { ARCH } from './diskplan';
import type { DriveKind } from './drives';

export type { DieRect } from './diskbase';
export { NAND_DIE, nandDiePlan, nandDieArt } from './disknand';
export { PLATTER, platterPlan, platterArt } from './diskplatter';

export const CTRL_DIE = { w: 200, h: 200 } as const;

type CtrlKind = 'iface' | 'cores' | 'queue' | 'ecc' | 'cache' | 'channel';
interface CtrlBlock {
  id: string;
  kind: CtrlKind;
  label: string;
  rect: base.DieRect;
  grid?: { cols: number; rows: number };
}
interface CtrlLink {
  kind: 'host' | 'data' | 'channel' | 'ctl';
  pts: [number, number][];
}
export interface CtrlPlan {
  w: number;
  h: number;
  blocks: CtrlBlock[];
  links: CtrlLink[];
  channels: number;
}

/** Some blocks of the controller die with their traces. */
type Parts = Pick<CtrlPlan, 'blocks' | 'links'>;

const mid = (r: base.DieRect): [number, number] => [r.x + r.w / 2, r.y + r.h / 2];

/** The interface down the west edge, the cores with their ECC and DRAM controller in the middle, and the traces between them. */
function coreColumn(nvme: boolean): Parts & { cores: base.DieRect } {
  const iface = base.rc([8, 52], [40, 96]),
    cores = base.rc([58, nvme ? 60 : 24], [86, nvme ? 56 : 66]),
    ecc = base.rc([58, nvme ? 122 : 98], [86, 32]),
    cache = base.rc([58, 160], [86, 32]);
  // (the host link runs level with the middle of the interface, or the cores' edge where that lies outside them)
  const hy = Math.min(cores.y + cores.h - 6, Math.max(cores.y + 6, mid(iface)[1])),
    [cx] = mid(cores);
  return {
    cores,
    blocks: [
      { id: 'iface', kind: 'iface', label: nvme ? 'PCIe x4' : 'SATA', rect: iface },
      { id: 'cores', kind: 'cores', label: 'FTL CORES', rect: cores, grid: { cols: 4, rows: 2 } },
      { id: 'ecc', kind: 'ecc', label: 'LDPC ECC', rect: ecc },
      { id: 'cache', kind: 'cache', label: 'DRAM CTL', rect: cache },
    ],
    links: [
      {
        kind: 'host',
        pts: [
          [iface.x + iface.w, hy],
          [cores.x, hy],
        ],
      },
      {
        kind: 'data',
        pts: [
          [cx, cores.y + cores.h],
          [cx, ecc.y],
        ],
      },
      {
        kind: 'data',
        pts: [
          [cx, ecc.y + ecc.h],
          [cx, cache.y],
        ],
      },
    ],
  };
}

/** The queues of an NVMe drive, over its cores. */
function queues(cores: base.DieRect): Parts {
  const q = base.rc([58, 8], [86, 44]),
    [qx] = mid(q);
  return {
    blocks: [{ id: 'queue', kind: 'queue', label: 'QUEUES', rect: q, grid: { cols: 4, rows: 2 } }],
    links: [
      {
        kind: 'ctl',
        pts: [
          [qx, q.y + q.h],
          [qx, cores.y],
        ],
      },
    ],
  };
}

/** An engine per channel down the east edge, fed from the cores by a lane of its own (a stub down the gap, one apart from the next). */
function channelEngines(n: number, cores: base.DieRect): Parts {
  const eh = n === 1 ? 64 : 38,
    gap = n === 1 ? 0 : 8,
    top = n === 1 ? 70 : 8,
    parts: Parts = { blocks: [], links: [] };
  for (let i = 0; i < n; i++) {
    const r = base.rc([154, top + i * (eh + gap)], [38, eh]),
      [, ey] = mid(r),
      sy = cores.y + (cores.h * (i + 0.5)) / n,
      bx = cores.x + cores.w + 2 + i * 1.8;
    parts.blocks.push({ id: `ch${i}`, kind: 'channel', label: `CH${i}`, rect: r });
    parts.links.push({
      kind: 'channel',
      pts: [
        [cores.x + cores.w, sy],
        [bx, sy],
        [bx, ey],
        [r.x, ey],
      ],
    });
  }
  return parts;
}

/** The plan of the controller die of a flash drive: the core column, the queues of an NVMe, an engine for each channel. */
export function ctrlDiePlan(kind: Exclude<DriveKind, 'hdd'>): CtrlPlan {
  const nvme = kind === 'ssd-nvme',
    n = ARCH[kind].channels,
    { w, h } = CTRL_DIE,
    core = coreColumn(nvme),
    parts = [core, ...(nvme ? [queues(core.cores)] : []), channelEngines(n, core.cores)];
  return { w, h, blocks: parts.flatMap((p) => p.blocks), links: parts.flatMap((p) => p.links), channels: n };
}

/** A block of the controller die: tinted and rimmed in its colour, its cell grid, its name. */
function ctrlBlock(T: Theme, { g, t }: base.Layers, { block: b, color }: { block: CtrlBlock; color: string }): void {
  const r = b.rect;
  g.roundRect(r.x, r.y, r.w, r.h, 3)
    .fill({ color: base.tint(T, color, 0.12) })
    .stroke({ width: 1.2, color });
  if (b.grid) {
    const gx = r.x + 6,
      gy = r.y + 17,
      gw = r.w - 12,
      gh = r.y + r.h - 5 - gy,
      cw = gw / b.grid.cols,
      ch = gh / b.grid.rows;
    for (let i = 0; i < b.grid.cols * b.grid.rows; i++) {
      g.roundRect(gx + (i % b.grid.cols) * cw + 1, gy + Math.floor(i / b.grid.cols) * ch + 1, cw - 2, ch - 2, 1.5);
    }
    g.fill({ color: mix(T.die, color, 0.4) });
  }
  if (b.kind === 'iface') {
    const tx = label(b.label, r.x + r.w / 2 + 3, r.y + r.h / 2, 11, T.ink, { weight: '700', anchor: [0.5, 0.5] });
    tx.rotation = -Math.PI / 2;
    t.addChild(tx);
    return;
  }
  t.addChild(
    label(b.label, r.x + 5, r.y + 8, Math.min(9.5, (r.w - 8) / (b.label.length * 0.64)), T.ink, {
      weight: '700',
      a: 0.95,
    }),
  );
}

/** A trace of the controller die in `color`, ending in pads. */
function drawLink(g: Graphics, { kind, pts }: CtrlLink, color: string): void {
  const [first] = pts;
  if (!first) {
    return;
  }
  g.moveTo(...first);
  for (const p of pts.slice(1)) {
    g.lineTo(...p);
  }
  g.stroke({ width: kind === 'channel' ? 1.4 : 1.8, color, alpha: 0.85, join: 'round' });
  for (const p of [first, pts.at(-1) ?? first]) {
    g.rect(p[0] - 1.8, p[1] - 1.8, 3.6, 3.6).fill({ color });
  }
}

/** The controller die's art over `ctrlDiePlan`: the silicon with its rim and pads, the blocks, the traces between them ending in pads. */
export function ctrlDieArt(T: Theme, kind: Exclude<DriveKind, 'hdd'>): Container {
  const plan = ctrlDiePlan(kind),
    root = new Container(),
    g = new Graphics(),
    t = new Container(),
    accent = accentOf(T, kind),
    colors: Record<CtrlKind, string> = {
      iface: T.alu,
      cores: T.br,
      queue: T.st,
      ecc: T.mul,
      cache: T.ld,
      channel: T.mul,
    };
  root.addChild(g, t);
  g.roundRect(0, 0, plan.w, plan.h, 5)
    .fill({ color: mix(T.die, '#000000', 0.3) })
    .stroke({ width: 1.6, color: mix(T.line, accent, 0.6) });
  const pad = 2.4;
  for (let p = 8; p + pad < plan.w - 6; p += pad * 2.4) {
    g.rect(p, 2.4, pad, pad);
    g.rect(p, plan.h - 2.4 - pad, pad, pad);
  }
  g.fill({ color: T.pin, alpha: 0.6 });
  g.poly([2, 2, 14, 2, 2, 14]).fill({ color: accent, alpha: 0.9 });
  const lc = { host: T.alu, data: T.st, channel: T.mul, ctl: T.mute };
  for (const l of plan.links) {
    drawLink(g, l, lc[l.kind]);
  }
  for (const b of plan.blocks) {
    ctrlBlock(T, { g, t }, { block: b, color: colors[b.kind] });
  }
  return root;
}
