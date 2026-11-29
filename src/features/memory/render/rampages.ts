// The pages of the RAM map (ramview.ts): a cell per page in its owner's colour, the DRAM's open rows, the programs' mapped pages, the outlines
// of the regions and a colour key on each stick.
/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
import type { Graphics } from 'pixi.js';
import { must } from '../../cpu/sim/must';
import type { RamMap } from '../../cpu/sim/pipesnap';
import type { RamRegion } from '../sim/ramregions';
import { CHIPS_PER_STICK, PAGE, chipContent, pageCells, regionColor, spanOutline } from './ramlayout';
import type * as ramlayoutTypes from './ramlayout';
import { cellAt, gridOf, slotAt } from './ramspot';
import { ownerName, ownerRegion, pageColor, vmSig } from './ramtext';
import { mix } from '@/core/render/ink';
import type { Theme } from '@/core/render/theme';

type ChipSlot = ramlayoutTypes.ChipSlot;

/** What the pages are drawn from. */
export interface PageScene {
  T: Theme;
  map: RamMap;
  chips: ChipSlot[];
  /** Per byte: the region that owns it (`ownerMap`). */
  own: Uint8Array;
  /** The zoom the line widths follow. */
  z: number;
  outlines: boolean;
  bands: boolean;
}

/** What of a map, besides its bytes and regions, changes the picture: the open rows and the page tables. */
export const mapSig = (m: RamMap): string => `${m.dram?.open.join(',') ?? ''}|${vmSig(m)}`;

/** The dark ground under each chip's pages. */
export function drawBacking(g: Graphics, slots: ChipSlot[], T: Theme): void {
  for (const slot of slots) {
    const r = chipContent(slot.rect);
    g.rect(r.x, r.y, r.w, r.h).fill({ color: mix(T.die, T.bg, 0.55), alpha: 0.95 });
  }
}

/** A page is one cell: its owner's colour, stronger the fuller it is. */
function drawCells(g: Graphics, { T, map, own }: PageScene, slot: ChipSlot): void {
  const grid = gridOf(slot);
  for (const { page, best, strength } of pageCells(map.image, own, slot)) {
    const color = best > 0 ? regionColor(must(map.regions[best - 1], 'page owner'), T) : T.mute;
    const { x, y } = cellAt(slot, grid, page);
    g.rect(x + 0.4, y + 0.4, grid.cw - 0.8, grid.ch - 0.8).fill({ color, alpha: strength });
  }
}

/** DRAM: pages are rows, interleaved over channels and banks, and the row open in each bank is outlined. */
function drawOpenRows(g: Graphics, { T, map, z }: PageScene, slot: ChipSlot): void {
  const d = map.dram;
  if (d?.rowBytes !== PAGE) {
    return;
  }
  const grid = gridOf(slot),
    pages = Math.ceil((slot.hi - slot.lo) / PAGE);
  for (const [bank, row] of d.open.entries()) {
    if (row < 0) {
      continue;
    }
    const channel = Math.floor(bank / d.banks),
      b = bank % d.banks,
      page = (row * d.banks + b) * d.channels + channel,
      off = page - slot.lo / PAGE; // the inverse of Dram.locate
    if (off < 0 || off >= pages) {
      continue;
    }
    const { x, y } = cellAt(slot, grid, off);
    g.rect(x + 1, y + 1, grid.cw - 2, grid.ch - 2).stroke({
      width: Math.max(0.5, 1.6 / z),
      color: T.ink,
      alpha: 0.85,
    });
  }
}

/** The lines between a chip's cells. */
function drawGrid(g: Graphics, { T, z }: PageScene, slot: ChipSlot): void {
  const { r, cw, ch } = gridOf(slot);
  for (let i = 0; i <= slot.tilesX; i++) {
    g.moveTo(r.x + i * cw, r.y).lineTo(r.x + i * cw, r.y + ch * slot.tilesY);
  }
  for (let j = 0; j <= slot.tilesY; j++) {
    g.moveTo(r.x, r.y + j * ch).lineTo(r.x + cw * slot.tilesX, r.y + j * ch);
  }
  g.stroke({ width: Math.max(0.15, 0.6 / z), color: T.line, alpha: 0.55 });
}

/** The page tables: a bar at the foot of every page a program has mapped, by what the table allows (read and run: cyan, read and write: magenta, all three: amber). */
function drawVmBars(g: Graphics, { T, map, chips }: PageScene): void {
  const seen = new Set<number>();
  for (const sp of map.vm?.spaces ?? []) {
    for (let i = 0; i < sp.pages.length; i += 3) {
      const frame = must(sp.pages[i + 1], 'page frame'),
        flags = must(sp.pages[i + 2], 'page flags');
      if (seen.has(frame)) {
        continue;
      }
      seen.add(frame);
      const slot = slotAt(chips, frame * PAGE);
      if (!slot) {
        continue;
      }
      const grid = gridOf(slot),
        { x, y } = cellAt(slot, grid, frame - slot.lo / PAGE),
        bar = Math.max(1.2, grid.ch * 0.16);
      g.rect(x + 1, y + grid.ch - bar - 0.6, grid.cw - 2, bar).fill({ color: pageColor(T, flags), alpha: 0.95 });
    }
  }
}

/** The outline of each region on each chip it reaches, in its colour. */
function drawRegions(g: Graphics, { T, map, chips, z }: PageScene): void {
  for (const region of map.regions) {
    const color = regionColor(region, T);
    for (const slot of chips) {
      const pts = spanOutline(Math.floor(region.lo / PAGE), Math.ceil(region.hi / PAGE), {
        lo: slot.lo / PAGE,
        hi: slot.hi / PAGE,
        cols: slot.tilesX,
      });
      if (pts.length === 0) {
        continue;
      }
      const { r, cw, ch } = gridOf(slot);
      g.poly(
        pts.flatMap(([x, y]) => [r.x + x * cw, r.y + y * ch]),
        true,
      ).stroke({ width: Math.max(0.35, 1.3 / z), color, alpha: 0.95, join: 'miter' });
    }
  }
}

/** The colours of the owners that hold part of [lo, hi), in the order their first region is listed. */
function ownerColors(T: Theme, regions: RamRegion[], { lo, hi }: { lo: number; hi: number }): string[] {
  const colors = new Map<string, string>();
  for (const r of regions) {
    const name = ownerName(r);
    if (Math.min(r.hi, hi) > Math.max(r.lo, lo) && !colors.has(name)) {
      colors.set(name, regionColor(ownerRegion(r), T));
    }
  }
  return [...colors.values()];
}

/** The key of a stick, colour only: a swatch per owner on this stick, then the read and write colours. A stick does not know how full it is. */
function drawKey(g: Graphics, { T, map }: PageScene, stick: ChipSlot[]): void {
  const [first] = stick;
  if (!first) {
    return;
  }
  const lo = Math.min(...stick.map((c) => c.lo)),
    hi = Math.max(...stick.map((c) => c.hi));
  const minY = Math.min(...stick.map((c) => c.rect.y)),
    maxY = Math.max(...stick.map((c) => c.rect.y + c.rect.h));
  const flip = first.rect.y > must(stick.at(-1), 'last chip').rect.y;
  // the key sits on the free end of the stick, away from the pins and the ECC chip
  const { x } = first.rect,
    y = flip ? maxY + 8 : minY - 14;
  const swatches = [...ownerColors(T, map.regions, { lo, hi }).slice(0, 6), T.alu, T.br];
  for (const [i, color] of swatches.entries()) {
    const gap = i >= swatches.length - 2 ? 6 : 0;
    g.roundRect(x + i * 11 + gap, y, 8, 6, 2).fill({ color });
  }
}

/** The pages' cells and, as the zoom allows, the region outlines on the chips and the key of each stick. */
export function drawPages(g: Graphics, scene: PageScene): void {
  for (const slot of scene.chips) {
    drawCells(g, scene, slot);
    if (scene.outlines) {
      drawOpenRows(g, scene, slot);
      drawGrid(g, scene, slot);
    }
  }
  if (scene.outlines) {
    drawVmBars(g, scene);
    drawRegions(g, scene);
  }
  if (scene.bands) {
    for (let s = 0; s < scene.chips.length; s += CHIPS_PER_STICK) {
      drawKey(g, scene, scene.chips.slice(s, s + CHIPS_PER_STICK));
    }
  }
}
