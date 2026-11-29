/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
// The NAND package of a flash drive (`diskdie.ts` re-exports it): its dies, each four planes of block cells with their page buffers over a strip of
// control and I/O. The plan is pure data (`nandDiePlan`); `nandDieArt` draws it. Tested in diskdie.test.ts.
import { Container, Graphics } from 'pixi.js';
import { label, mix } from '@/core/render/ink';
import type { Theme } from '@/core/render/theme';
import { accentOf } from './diskart';
import * as base from './diskbase';
import type { DriveKind } from './drives';

export const NAND_DIE = { w: 252, h: 168 } as const;

interface NandPlane {
  rect: base.DieRect;
  array: base.DieRect;
  decoder: base.DieRect;
  buffer: base.DieRect;
}
interface NandTile {
  rect: base.DieRect;
  planes: NandPlane[];
  periphery: { id: string; label: string; rect: base.DieRect }[];
}
export interface NandPlan {
  w: number;
  h: number;
  tiles: NandTile[];
}

/** The blocks of the strip along the foot of a die, with the share of its width each takes. */
const PERIPHERY: [string, number][] = [
  ['CONTROL', 0.34],
  ['I/O + PADS', 0.3],
  ['CHARGE PUMP', 0.2],
  ['ECC', 0.16],
];

/** One NAND die over `r`: four planes in two rows (the cell array with its row decoder at the west and its page buffer along the foot) over a strip of control and I/O. */
function nandTile(r: base.DieRect): NandTile {
  const k = r.w / NAND_DIE.w,
    m = 8 * k,
    pw = (r.w - 3 * m) / 2,
    ph = 58 * k,
    planes: NandPlane[] = [];
  for (let i = 0; i < 4; i++) {
    const p = base.rc([r.x + m + (i % 2) * (pw + m), r.y + m + Math.floor(i / 2) * (ph + m * 0.9)], [pw, ph]);
    planes.push({
      rect: p,
      decoder: base.rc([p.x + k, p.y + k], [7 * k, p.h - 2 * k]),
      array: base.rc([p.x + 9 * k, p.y + k], [p.w - 10 * k, p.h - 12 * k]),
      buffer: base.rc([p.x + 9 * k, p.y + p.h - 10 * k], [p.w - 10 * k, 9 * k]),
    });
  }
  const sy = r.y + m + 2 * (ph + m * 0.9) + m * 0.2,
    sh = r.y + r.h - m - sy,
    periphery: NandTile['periphery'] = [];
  let x = r.x + m;
  for (const [n, share] of PERIPHERY) {
    const w = (r.w - 2 * m) * share - 2 * k;
    periphery.push({ id: n, label: n, rect: base.rc([x, sy], [w, sh]) });
    x += w + 2 * k;
  }
  return { rect: r, planes, periphery };
}

/** The plan of a NAND package's face: one die, or four stacked dies shown side by side (two by two). */
export function nandDiePlan(dies: 1 | 4): NandPlan {
  const { w, h } = NAND_DIE;
  if (dies === 1) {
    return { w, h, tiles: [nandTile(base.rc([0, 0], [w, h]))] };
  }
  const tw = (w - 4) / 2,
    th = (h - 4) / 2;
  return {
    w,
    h,
    tiles: [0, 1, 2, 3].map((i) =>
      nandTile(base.rc([1 + (i % 2) * (tw + 2), 1 + Math.floor(i / 2) * (th + 2)], [tw, th])),
    ),
  };
}

/** A row of pads along the bottom edge of the NAND die in `r`. */
function drawNandPads(T: Theme, g: Graphics, r: base.DieRect): void {
  const k = r.w / NAND_DIE.w,
    pad = 2 * k;
  for (let x = r.x + 6 * k; x + pad < r.x + r.w - 5 * k; x += pad * 2.3) {
    g.rect(x, r.y + r.h - 4.2 * k, pad, pad);
  }
  g.fill({ color: T.pin, alpha: 0.65 });
}

/** The planes of a die drawn at scale `k`: their cell arrays (a grid of block cells) with their decoders and page buffers. */
function drawPlanes(T: Theme, { g, t }: base.Layers, { planes, k }: { planes: NandPlane[]; k: number }): void {
  for (const [i, p] of planes.entries()) {
    const a = p.array,
      cols = 14,
      rows = 5,
      cw = a.w / cols,
      ch = a.h / rows;
    g.roundRect(p.rect.x, p.rect.y, p.rect.w, p.rect.h, 2 * k)
      .fill({ color: base.tint(T, T.mul, 0.1) })
      .stroke({ width: Math.max(0.5, 0.9 * k), color: T.mul, alpha: 0.85 });
    for (let j = 0; j < cols * rows; j++) {
      g.rect(a.x + (j % cols) * cw + 0.4 * k, a.y + Math.floor(j / cols) * ch + 0.4 * k, cw - 0.8 * k, ch - 0.8 * k);
    }
    g.fill({ color: mix(T.die, T.mul, 0.4) });
    g.rect(p.decoder.x, p.decoder.y, p.decoder.w, p.decoder.h).fill({ color: T.st, alpha: 0.45 });
    g.rect(p.buffer.x, p.buffer.y, p.buffer.w, p.buffer.h).fill({ color: T.ld, alpha: 0.55 });
    if (k > 0.7) {
      t.addChild(label(`PLANE ${i}`, a.x + 3, a.y + 6, 5.5, T.ink, { weight: '700', a: 0.85 }));
    }
  }
}

/** The blocks of the strip of control and I/O of a die drawn at scale `k`. */
function drawPeriphery(T: Theme, { g, t }: base.Layers, { periphery, k }: Pick<NandTile, 'periphery'> & { k: number }) {
  const lc = [T.br, T.alu, T.ld, T.mul];
  for (const [i, b] of periphery.entries()) {
    const color = lc[i % lc.length] ?? T.mul;
    g.roundRect(b.rect.x, b.rect.y, b.rect.w, b.rect.h, 1.5 * k)
      .fill({ color: base.tint(T, color, 0.16) })
      .stroke({ width: Math.max(0.5, 0.8 * k), color, alpha: 0.85 });
    if (k > 0.7) {
      t.addChild(
        label(
          b.label,
          b.rect.x + 3,
          b.rect.y + b.rect.h / 2,
          Math.min(5.2, (b.rect.w - 5) / (b.label.length * 0.62)),
          T.ink,
          { weight: '700', a: 0.9 },
        ),
      );
    }
  }
}

/** One NAND die's art: the silicon, the planes, the periphery's blocks, a row of pads. */
function drawNandTile(T: Theme, layers: base.Layers, { tile, accent }: { tile: NandTile; accent: string }): void {
  const { g } = layers,
    r = tile.rect,
    k = r.w / NAND_DIE.w;
  g.roundRect(r.x, r.y, r.w, r.h, 4 * k)
    .fill({ color: mix(T.die, '#000000', 0.22) })
    .stroke({ width: Math.max(0.6, 1.2 * k), color: mix(T.line, accent, 0.6) });
  drawPlanes(T, layers, { planes: tile.planes, k });
  drawPeriphery(T, layers, { periphery: tile.periphery, k });
  drawNandPads(T, g, r);
  g.poly([r.x + k, r.y + k, r.x + 9 * k, r.y + k, r.x + k, r.y + 9 * k]).fill({
    color: accent,
    alpha: 0.9,
  });
}

/** A NAND package's face: its dies (`nandDiePlan`) on the dark substrate. */
export function nandDieArt(T: Theme, dies: 1 | 4, kind: Exclude<DriveKind, 'hdd'> = 'ssd-nvme'): Container {
  const plan = nandDiePlan(dies),
    root = new Container(),
    g = new Graphics(),
    t = new Container();
  root.addChild(g, t);
  g.roundRect(0, 0, plan.w, plan.h, 4).fill({ color: mix(T.die, '#000000', 0.45) });
  for (const tile of plan.tiles) {
    drawNandTile(T, { g, t }, { tile, accent: accentOf(T, kind) });
  }
  if (dies === 1) {
    t.addChild(label('NAND', 14, 6, 6, T.mute, { a: 0.9 }));
  }
  return root;
}
