// The CPU die of the game (docs/DIE.md "Core tiles"). A single-core CPU is one `PlanView`. A multicore CPU is the shared part (edge ring, shared L2,
// system bus) as one `PlanView` and a `PlanView` per core tile, each replaying its own hardware core's cycles, so every core runs live and zooming in
// opens up the insides of each (a tile's zoom is the die's times its scale). Zoomed out, each tile wears a wash in the tint of the job thread it runs
// with its pipeline as a row of cells, so the whole chip reads at a glance; the wash fades as the tile's insides become readable.

import { Container } from 'pixi.js';
import type { Snapshot } from '@/worker/protocol';
import type { Theme } from '@/core/render/theme';
import type { CpuPlan } from '../core/cpuplan';
import * as coreplan from '../core/coreplan';
import * as dieview from './dieview';
import * as uncore from './uncore';
import * as lod from '@/core/render/lod/lod';
import { TileWashes } from './diewashset';

/** The tile's insides take over from the wash between these zooms of the tile (the die's zoom times the tile's scale). */
const WASH_FROM = 0.55,
  WASH_TO = 0.85;

/** How far the view centre is from the rectangle (0 inside it), in half-diagonals of the view. */
function centreDist(r: lod.LodRect, view: lod.LodRect): number {
  const cx = view.x + view.w / 2,
    cy = view.y + view.h / 2;
  const dx = Math.max(r.x - cx, 0, cx - (r.x + r.w)),
    dy = Math.max(r.y - cy, 0, cy - (r.y + r.h));
  return Math.hypot(dx, dy) / (Math.hypot(view.w, view.h) / 2 || 1);
}

export class DieView {
  readonly root = new Container();
  T!: Theme;
  private mem: ((e: dieview.MemoryTouch) => void) | null = null;
  private readonly shared = new dieview.PlanView();
  private cores: { view: dieview.PlanView; tile: coreplan.CoreTile }[] = [];
  private readonly tilesAt = new Container();
  private readonly washes = new TileWashes();
  private view: lod.LodRect | null = null;
  /** For each hardware core (tile), the logical core its reaches for RAM are put down to. */
  private logical: number[] = [];
  private z = 1;
  private zSeen = 1;
  private plan: CpuPlan | null = null;

  /** `bare`: the 3D view's (three/chips3d.ts): the near layer's still art and the colour key are not drawn (the die's baked face has them). */
  constructor(private readonly bare = false) {
    this.shared.still = !bare;
    this.shared.legendOn = !bare;
    this.root.addChild(this.shared.root, this.tilesAt, this.washes.washLayer, this.washes.tagLayer);
  }

  /** Told every time a core reaches out to RAM, for the memory sticks (set by board.ts). */
  get onMemory(): ((e: dieview.MemoryTouch) => void) | null {
    return this.mem;
  }
  set onMemory(f: ((e: dieview.MemoryTouch) => void) | null) {
    this.mem = f;
    this.shared.onMemory = f;
    for (const [k, c] of this.cores.entries()) {
      c.view.onMemory = this.tileMem(k);
    }
  }

  /** A tile's reaches for RAM, told with the logical core they came from (a hardware core with threads reports the first one: the thread is not in the replay). */
  private tileMem(k: number): ((e: dieview.MemoryTouch) => void) | null {
    if (!this.mem) {
      return null;
    }
    return (e) => this.mem?.({ ...e, core: this.logical[k] ?? k });
  }

  /** Told when a core takes an interrupt (set by board.ts). */
  private irq: ((line: number) => void) | null = null;
  get onInterrupt(): ((line: number) => void) | null {
    return this.irq;
  }
  set onInterrupt(f: ((line: number) => void) | null) {
    this.irq = f;
    this.shared.onInterrupt = f;
    for (const c of this.cores) {
      c.view.onInterrupt = f;
    }
  }

  /** A load or store reached a register of a unit on the die (the interrupt controller, timer, MPU, MMU): its block and wire light (the units are shared by the cores). */
  poke(unit: 'intc' | 'timer' | 'mpu' | 'mmu', write: boolean, now: number): void {
    this.shared.poke(unit, write, now);
  }

  /** A core's access reached an outer unit of the die (the memory controller, the shared L2, PCIe, USB, the display): its block shows it. */
  touchUnit(unit: uncore.UncoreUnit, now: number, access: { write: boolean; addr?: number }): void {
    this.shared.touchUnit(unit, now, access);
  }

  setPlan(T: Theme, plan: CpuPlan): void {
    this.T = T;
    this.plan = plan;
    this.dropCores();
    const sp = coreplan.splitPlan(plan);
    if (!sp) {
      this.shared.setPlan(T, plan);
      this.shared.scrubLead = true;
      this.setZoom(this.z, this.zSeen, this.view);
      return;
    }
    this.shared.scrubLead = false;
    this.shared.setPlan(T, sp.shared);
    for (const tile of sp.tiles) {
      const view = new dieview.PlanView();
      view.legendOn = false;
      view.still = !this.bare;
      view.scrubLead = false;
      view.onInterrupt = this.irq;
      view.setPlan(T, tile.plan, tile.motion);
      this.tilesAt.addChild(view.root);
      this.cores.push({ view, tile });
      view.onMemory = this.tileMem(this.cores.length - 1);
    }
    this.setZoom(this.z, this.zSeen, this.view);
  }

  clear(): void {
    this.plan = null;
    this.dropCores();
    this.shared.clear();
  }

  private dropCores(): void {
    for (const c of this.cores) {
      c.view.clear();
      c.view.root.destroy({ children: true });
    }
    this.cores = [];
    this.washes.clear();
  }

  /**
   * `seen` is the zoom of the die as a whole (the shared part reads it). With the `view`, each core tile reads the zoom by its own distance from
   * the view centre, and its wash and its insides trade places on it: the insides show only as the wash goes (and are not drawn while it covers
   * them), so the two never overlap. Deeper than `DEVICE_LOD.die.core` the core view takes over: the shared part and every tile but the one under
   * the view centre fade out, so what is left is the one core.
   */
  setZoom(z: number, seen = z, view: lod.LodRect | null = this.view): void {
    this.z = z;
    this.zSeen = seen;
    this.view = view;
    // each tile's zoom by its own distance from the view centre; the core view starts from the best-placed one, so zooming on a core off the middle of the die still gets there
    const seenOf = this.cores.map((c) => (view ? lod.seenZoom(z, lod.deviceLod(c.tile.rect, view).focus) : seen));
    const [c0, c1] = lod.DEVICE_LOD.die.core,
      coreView = lod.smooth(c0, c1, Math.max(seen, ...seenOf));
    this.shared.setZoom(z, seen);
    this.shared.root.alpha = 1 - coreView;
    this.shared.root.visible = coreView < 0.99;
    for (const [k, c] of this.cores.entries()) {
      const s = seenOf[k] ?? seen;
      c.view.setZoom(z * c.tile.scale, s * c.tile.scale);
      const a = 1 - lod.smooth(WASH_FROM, WASH_TO, s * c.tile.scale);
      // the tile the view centre is over keeps itself; the others fade as the core view comes in
      const keep = view ? 1 - coreView * lod.smooth(0, 0.08, centreDist(c.tile.rect, view)) : 1;
      c.view.root.alpha = (1 - a) * keep;
      c.view.root.visible = c.view.root.alpha > 0.01;
      this.washes.wear(k, a, keep);
    }
  }

  /** A new snapshot: each core tile's replay gets its hardware core's cycles (a single-core die gets `pipe`). */
  update(s: Snapshot | null, _simple: boolean, now: number): void {
    this.shared.setUncore(uncore.uncoreInput(s), now);
    if (this.cores.length === 0) {
      this.shared.update(s?.pipe ?? null);
      return;
    }
    const cs = s?.cores;
    const sel = cs ? (cs.live[cs.selected]?.hw ?? 0) : 0;
    for (const [k, c] of this.cores.entries()) {
      c.view.scrubLead = k === sel;
      c.view.update(cs?.tiles[k] ?? null);
    }
    this.logical = [];
    for (const l of cs?.live ?? []) {
      if (this.logical[l.hw] === undefined || (l.job !== 0 && !l.parked)) {
        this.logical[l.hw] = l.core;
      }
    }
    this.washes.update(cs, { T: this.T, tiles: this.cores.map((c) => c.tile), inorder: this.plan?.arch === 'inorder' });
  }

  frame(now: number, paused = false, draw = true): void {
    if (this.cores.length === 0) {
      this.shared.frame(now, paused, draw);
      return;
    }
    this.shared.frameUncore(now, draw && this.shared.root.visible);
    for (const c of this.cores) {
      c.view.frame(now, paused, draw && c.view.root.visible);
    }
  }
}
