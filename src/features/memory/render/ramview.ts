import { Container, Graphics } from 'pixi.js';
import type { RamMap } from '../../cpu/sim/pipesnap';
import { CHIPS_PER_STICK, chipLayout, ownerMap } from './ramlayout';
import type * as ramlayoutTypes from './ramlayout';
import { drawBacking, drawPages, mapSig } from './rampages';
import { LENS_H, LENS_W, RamLens } from './ramlens';
import { MAX_CORE_TOUCHES, MAX_TOUCHES, RamTouches, TOUCH_MS } from './ramtouches';
import type * as ramtouchesTypes from './ramtouches';
import type { Rect } from '../../board/render/layout/layout';
import type { Theme } from '@/core/render/theme';
import { DEVICE_LOD, SHOWN, bandAlpha, deviceLod, onBand, seenZoom } from '@/core/render/lod/lod';
import type * as lodTypes from '@/core/render/lod/lod';

export { vmNote } from './ramtext';

// The memory sticks as a map of RAM (docs/DIE.md "Memory"). Every DRAM chip is a grid of cells, one per 256-byte page (a block of the drive):
// the colour is the owner (the boot ROM grey, the OS pale, each program by its type), the strength is how full the page is. Zoomed in, the
// regions are outlined, each stick shows how full it is, and a magnifier beside the address the CPU touches last reads the memory as text:
// the instructions of the code, the words of the data. Cells are drawn only when the memory changes, so the view costs next to nothing.

type Touch = ramtouchesTypes.Touch;

// the zoom levels are in lod.ts (`DEVICE_LOD.ram`): below `show` the traces are the picture, the view fades in over it
const SHOW_Z = DEVICE_LOD.ram.show,
  OUTLINE_Z = DEVICE_LOD.ram.outline,
  BAND_Z = DEVICE_LOD.ram.band;
/** A chip with no place on the board: the 3D board gives none, and the sticks keep only their windows of the address space. */
const NO_RECT: Rect = { x: 0, y: 0, w: 0, h: 0 };

export class RamView {
  readonly root = new Container();
  private T: Theme | null = null;
  private chips: ramlayoutTypes.ChipSlot[] = [];
  private sticks: ramlayoutTypes.Stick[] = [];
  private rects: Rect[] = [];
  private map: RamMap | null = null;
  private idle: RamMap | null = null;
  private prev: Uint8Array | null = null;
  private regionSig = '';
  private own: Uint8Array = new Uint8Array(0);
  private touches: Touch[] = [];
  private lastTouch: Touch | null = null;
  private zoom = 1;
  /** The zoom the sticks are seen at (lod.ts `seenZoom`: less the further from the centre); the stages read it, the line widths read `zoom`. */
  private seen = 1;
  private imgVersion = 0;

  private readonly back = new Graphics();
  private readonly outG = new Graphics();
  private readonly names = new Container();
  private readonly reaches = new RamTouches();
  private readonly lens = new RamLens();
  private outSig = '';
  private stickSig = '';

  constructor() {
    this.root.addChild(this.back, this.outG, this.names, this.reaches.g, this.reaches.layer, this.lens.root);
    this.root.visible = false;
  }

  /** The chips of the installed sticks (four per stick, in device order), for a new scene. */
  setScene(T: Theme, rects: Rect[]): void {
    this.T = T;
    this.rects = rects;
    this.reaches.reset();
    this.lens.reset();
    this.outSig = '';
    this.back.clear();
    this.outG.clear();
    this.regionSig = '';
    this.layout();
  }

  /**
   * With no chip rects (the 3D board: its sticks show their own map, `rammap3d.ts`) nothing is drawn, but each stick still holds its window of the
   * address space, so `stickOf` can tell which one answers a reach.
   */
  private layout(): void {
    this.chips = [];
    const bytes = this.map?.bytes ?? 0;
    const drawn = this.rects.length > 0;
    if (!this.map || (!drawn && this.sticks.length === 0)) {
      return;
    }
    this.chips = chipLayout(
      drawn ? this.rects : this.sticks.flatMap(() => Array.from({ length: CHIPS_PER_STICK }, () => NO_RECT)),
      this.sticks,
      bytes,
    );
    if (drawn && this.T) {
      drawBacking(this.back, this.chips, this.T);
    }
  }

  /** The installed sticks (slot number and size, in device order); a change lays the chips out again. */
  setSticks(sticks: ramlayoutTypes.Stick[]): void {
    const sig = sticks.map((s) => `${s.idx}:${s.bytes}`).join('|');
    if (sig === this.stickSig) {
      return;
    }
    this.stickSig = sig;
    this.sticks = sticks;
    this.prev = null;
    if (this.map) {
      this.layout();
    }
    this.regionSig = '';
  }

  setZoom(z: number): void {
    this.zoom = z;
    this.seen = z;
  }

  /** The CPU reached for a RAM address (a fetch, a load, a store): that spot lights in the colour of the instruction. */
  // oxlint-disable-next-line max-params -- the board calls it positionally (core/render/live/touch.ts): what, where, which colour, which core
  touch(kind: string, addr: number, color: string, core?: number): void {
    const t: Touch = { addr, kind, color, t: performance.now(), core };
    this.touches.push(t);
    if (this.touches.length > (core === undefined ? MAX_TOUCHES : MAX_CORE_TOUCHES)) {
      this.touches.shift();
    }
    this.lastTouch = t;
  }

  /** A new RAM map from a snapshot (null: the machine is off). */
  setMap(snap: RamMap | null): void {
    // the machine is off (no snapshot of its memory): the sticks still show, empty, at the size they hold
    const m = snap ?? this.idleMap();
    if (!m) {
      this.map = null;
      this.prev = null;
      this.root.visible = false;
      return;
    }
    const sizeChanged = !this.map || this.map.bytes !== m.bytes;
    this.map = m;
    if (sizeChanged || this.chips.length === 0) {
      this.prev = null;
      this.layout();
    }
    const sig = m.regions.map((r) => `${r.id}:${r.lo}:${r.hi}:${r.codeEnd ?? 0}:${r.type ?? ''}`).join('|');
    if (sig !== this.regionSig) {
      this.regionSig = sig;
      this.recolor(m.regions);
    }
    // no chips, nothing drawn (the 3D board): the whole image is not compared byte by byte on every snapshot
    if (this.rects.length === 0) {
      this.prev = null;
      return;
    }
    const { prev } = this;
    let changed = !prev;
    if (prev) {
      for (let a = 0; a < m.image.length; a++) {
        if (prev[a] !== m.image[a]) {
          changed = true;
          break;
        }
      }
    }
    if (changed) {
      this.imgVersion++;
    }
    this.prev = m.image;
  }

  /** A map of blank memory the size of the installed sticks (null: no sticks). Kept while the size is the same, so an idle machine redraws nothing. */
  private idleMap(): RamMap | null {
    const bytes = this.sticks.reduce((n, s) => n + s.bytes, 0);
    if (bytes <= 0) {
      return null;
    }
    if (this.idle?.bytes !== bytes) {
      this.idle = { bytes, filled: [], code: [], regions: [], image: new Uint8Array(bytes) };
    }
    return this.idle;
  }

  private recolor(regions: RamMap['regions']): void {
    if (!this.T) {
      return;
    }
    this.own = ownerMap(regions, this.map?.image.length ?? 0);
    this.outSig = '';
  }

  /** Per frame (`inner`: the interior of the board shows, not the exterior covering it). */
  frame(inner: boolean, wall = performance.now(), view?: lodTypes.LodRect): void {
    this.seen = this.seenIn(view);
    const fade = bandAlpha(this.seen, onBand(SHOW_Z));
    const show =
      inner && this.map !== null && this.rects.length > 0 && this.chips.length > 0 && fade > SHOWN && this.inView(view);
    this.root.visible = show;
    this.root.alpha = fade;
    if (!show) {
      return;
    }
    this.touches = this.touches.filter((t) => wall - t.t < TOUCH_MS);
    this.drawOutlines();
    this.drawOverlays(wall);
  }

  /** The magnifier, then the reaches (their thread ends on the magnifier). */
  private drawOverlays(wall: number): void {
    const { T, map, chips, zoom, seen, lastTouch: last } = this;
    this.lens.draw({ T, map, chips, last, zoom, seen, memSig: `${this.imgVersion}|${this.regionSig}`, wall });
    const lensAt = this.lens.root.visible ? this.lens.at : null;
    this.reaches.draw({
      T,
      map,
      chips,
      touches: this.touches,
      last,
      lensAt,
      zoom,
      words: seen >= BAND_Z,
      wall,
    });
  }

  /** Whether the sticks (and the magnifier beside a touched spot) are in `view`; without a view, or sticks, nothing is skipped on a guess. */
  private inView(view?: lodTypes.LodRect): boolean {
    const r = this.bounds();
    return (
      !view ||
      !r ||
      deviceLod({ x: r.x - LENS_W, y: r.y - LENS_H, w: r.w + 2 * LENS_W, h: r.h + 2 * LENS_H }, view).onScreen
    );
  }

  /** The zoom the sticks are seen at: the camera zoom, less the further the sticks are from the view centre. */
  private seenIn(view?: lodTypes.LodRect): number {
    const r = this.bounds();
    if (!view || !r) {
      return this.zoom;
    }
    const p = deviceLod(r, view);
    return seenZoom(this.zoom, p.focus);
  }

  /** The box around all the chips of the sticks, or null with none. */
  private bounds(): lodTypes.LodRect | null {
    if (this.rects.length === 0) {
      return null;
    }
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (const r of this.rects) {
      x0 = Math.min(x0, r.x);
      y0 = Math.min(y0, r.y);
      x1 = Math.max(x1, r.x + r.w);
      y1 = Math.max(y1, r.y + r.h);
    }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }

  /** The slot number of the stick that holds `addr` (-1: none). */
  stickOf(addr: number): number {
    const i = this.chips.findIndex((s) => addr >= s.lo && addr < s.hi);
    return i === -1 ? -1 : (this.sticks[Math.floor(i / CHIPS_PER_STICK)]?.idx ?? -1);
  }

  /** The pages' cells, region outlines and keys on the chips. */
  private drawOutlines(): void {
    const { map, T, seen } = this;
    if (!map || !T) {
      return;
    }
    // line widths follow the zoom in quarter-octave steps (about 19 %): a redraw per step, not one per tenth of a zoom while the wheel turns
    const q = Math.round(Math.log2(this.zoom) * 4);
    const outlines = seen >= OUTLINE_Z,
      bands = seen >= BAND_Z;
    const sig = `${this.regionSig}|${q}|${outlines ? 1 : 0}${bands ? 1 : 0}|${this.imgVersion}|${mapSig(map)}`;
    if (sig === this.outSig) {
      return;
    }
    this.outSig = sig;
    this.outG.clear();
    drawPages(this.outG, { T, map, chips: this.chips, own: this.own, z: 2 ** (q / 4), outlines, bands });
  }
}
