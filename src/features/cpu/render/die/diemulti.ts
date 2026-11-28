// The CPU die of the game (docs/DIE.md "Core tiles"). A single-core CPU is one `PlanView`. A multicore CPU is the shared part (edge ring, shared L2,
// system bus) as one `PlanView` and a `PlanView` per core tile, each replaying its own hardware core's cycles, so every core runs live and zooming in
// opens up the insides of each (a tile's zoom is the die's times its scale). Zoomed out, each tile wears a wash in the tint of the job thread it runs
// with its pipeline as a row of cells, so the whole chip reads at a glance; the wash fades as the tile's insides become readable.

import { Container, Graphics } from 'pixi.js';
import type { CoresSnap } from '../../sim/pipesnap';
import * as coretiles from '../core/coretiles';
import type { Snapshot } from '@/worker/protocol';
import type { Theme } from '@/core/render/theme';
import type { CpuPlan } from '../core/cpuplan';
import * as coreplan from '../core/coreplan';
import * as corestats from '../core/corestats';
import * as dieview from './dieview';
import * as diewash from './diewash';
import type { Wash } from './diewashtypes';
import * as uncore from './uncore';
import { traceOpen } from '@/app/scrub';
import { effect } from '@preact/signals';
import * as lod from '@/core/render/lod/lod';

/** The tile's insides take over from the wash between these zooms of the tile (the die's zoom times the tile's scale). */
const WASH_FROM = 0.55,
  WASH_TO = 0.85;

export class DieView {
  readonly root = new Container();
  T!: Theme;
  private mem: ((e: dieview.MemoryTouch) => void) | null = null;
  private shared = new dieview.PlanView();
  private cores: { view: dieview.PlanView; tile: coreplan.CoreTile }[] = [];
  private tilesAt = new Container();
  /** The wash of each tile (its own container, so a tile far from the centre of the view fades by its own distance). */
  private washLayer = new Container();
  /** The core badges and borders of the tiles: they stay when the wash has faded, so a core you zoomed into still says which it is. */
  private tagLayer = new Container();
  private washes: Wash[] = [];
  /** How much of itself each tile keeps in the core view (1: all; a tile away from the centre of the view fades out when only the core in focus should show). */
  private keep: number[] = [];
  private ringOn = false;
  /** How much of its wash each tile still wears (1: all). */
  private washA: number[] = [];
  private view: lod.LodRect | null = null;
  private rateOf = new corestats.CoreRateTracker();
  private rate: corestats.CoreRate[] = [];
  /** For each hardware core (tile), the logical core its reaches for RAM are put down to. */
  private logical: number[] = [];
  private sig = '';
  private z = 1;
  private zSeen = 1;
  private plan: CpuPlan | null = null;

  /** `bare`: the 3D view's (three/chips3d.ts): the near layer's still art and the colour key are not drawn (the die's baked face has them). */
  constructor(private readonly bare = false) {
    this.shared.still = !bare;
    this.shared.legendOn = !bare;
    this.root.addChild(this.shared.root, this.tilesAt, this.washLayer, this.tagLayer);
    // the ring marks the core the Trace panel follows: it shows only while the panel is open
    effect(() => {
      const on = traceOpen.value;
      for (const w of this.washes) {
        w.ring.visible = on;
      }
      this.ringOn = on;
    });
  }

  /** Told every time a core reaches out to RAM, for the memory sticks (set by board.ts). */
  get onMemory() {
    return this.mem;
  }
  set onMemory(f: ((e: dieview.MemoryTouch) => void) | null) {
    this.mem = f;
    this.shared.onMemory = f;
    this.cores.forEach((c, k) => {
      c.view.onMemory = this.tileMem(k);
    });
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
  get onInterrupt() {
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
  poke(unit: 'intc' | 'timer' | 'mpu' | 'mmu', write: boolean, now: number) {
    this.shared.poke(unit, write, now);
  }

  /** A core's access reached an outer unit of the die (the memory controller, the shared L2, PCIe, USB, the display): its block shows it. */
  touchUnit(unit: uncore.UncoreUnit, now: number, access: { write: boolean; addr?: number }) {
    this.shared.touchUnit(unit, now, access);
  }

  setPlan(T: Theme, plan: CpuPlan) {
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

  clear() {
    this.plan = null;
    this.dropCores();
    this.shared.clear();
  }

  private dropCores() {
    for (const c of this.cores) {
      c.view.clear();
      c.view.root.destroy({ children: true });
    }
    this.cores = [];
    for (const w of this.washes) {
      w.box.destroy({ children: true });
      w.tag.destroy({ children: true });
    }
    this.washes = [];
    this.washA = [];
    this.keep = [];
    this.rateOf = new corestats.CoreRateTracker();
    this.rate = [];
    this.sig = '';
  }

  /**
   * `seen` is the zoom of the die as a whole (the shared part reads it). With the `view`, each core tile reads the zoom by its own distance from
   * the view centre, and its wash and its insides trade places on it: the insides show only as the wash goes (and are not drawn while it covers
   * them), so the two never overlap. Deeper than `DEVICE_LOD.die.core` the core view takes over: the shared part and every tile but the one under
   * the view centre fade out, so what is left is the one core.
   */
  setZoom(z: number, seen = z, view: lod.LodRect | null = this.view) {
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
    this.cores.forEach((c, k) => {
      const s = seenOf[k]!;
      c.view.setZoom(z * c.tile.scale, s * c.tile.scale);
      const a = 1 - lod.smooth(WASH_FROM, WASH_TO, s * c.tile.scale);
      this.washA[k] = a;
      // the tile the view centre is over keeps itself; the others fade as the core view comes in
      this.keep[k] = view ? 1 - coreView * lod.smooth(0, 0.08, this.centreDist(c.tile.rect, view)) : 1;
      c.view.root.alpha = (1 - a) * this.keep[k]!;
      c.view.root.visible = c.view.root.alpha > 0.01;
      this.wearWash(k);
    });
  }

  /** How far the view centre is from the rectangle (0 inside it), in half-diagonals of the view. */
  private centreDist(r: lod.LodRect, view: lod.LodRect): number {
    const cx = view.x + view.w / 2,
      cy = view.y + view.h / 2;
    const dx = Math.max(r.x - cx, 0, cx - (r.x + r.w)),
      dy = Math.max(r.y - cy, 0, cy - (r.y + r.h));
    return Math.hypot(dx, dy) / (Math.hypot(view.w, view.h) / 2 || 1);
  }

  /** The wash and the tags (border, badges, selection ring) of tile `k`, made when first drawn. */
  private washAt(k: number) {
    let w = this.washes[k];
    if (!w) {
      const box = new Container(),
        g = new Graphics(),
        texts = new Container();
      box.addChild(g, texts);
      this.washLayer.addChild(box);
      const tag = new Container(),
        badge = new Graphics(),
        tagTexts = new Container(),
        ring = new Graphics();
      tag.addChild(badge, tagTexts, ring);
      this.tagLayer.addChild(tag);
      ring.visible = this.ringOn;
      w = { box, g, texts, tag, badge, tagTexts, ring };
      this.washes[k] = w;
    }
    return w;
  }

  /** Apply how much wash tile `k` wears (the tint fades with it, the big labels and cells faster, so they are gone before the insides read) and how much of the tile the core view keeps. */
  private wearWash(k: number): void {
    const w = this.washes[k],
      a = this.washA[k] ?? 1,
      keep = this.keep[k] ?? 1;
    if (!w) {
      return;
    }
    w.g.alpha = a;
    w.texts.alpha = a * a;
    w.box.alpha = keep;
    w.box.visible = a * keep > 0.01;
    w.tag.alpha = keep;
    w.tag.visible = keep > 0.01;
  }

  /** A new snapshot: each core tile's replay gets its hardware core's cycles (a single-core die gets `pipe`). */
  update(s: Snapshot | null, _simple: boolean, now: number) {
    this.shared.setUncore(uncore.uncoreInput(s), now);
    if (this.cores.length === 0) {
      this.shared.update(s?.pipe ?? null);
      return;
    }
    const cs = s?.cores;
    const sel = cs ? (cs.live[cs.selected]?.hw ?? 0) : 0;
    this.cores.forEach((c, k) => {
      c.view.scrubLead = k === sel;
      c.view.update(cs?.tiles[k] ?? null);
    });
    this.rate = this.rateOf.update(cs?.stats);
    this.logical = [];
    for (const l of cs?.live ?? []) {
      if (this.logical[l.hw] === undefined || (l.job !== 0 && !l.parked)) {
        this.logical[l.hw] = l.core;
      }
    }
    this.drawWash(cs);
  }

  frame(now: number, paused = false, draw = true) {
    if (this.cores.length === 0) {
      this.shared.frame(now, paused, draw);
      return;
    }
    this.shared.frameUncore(now, draw && this.shared.root.visible);
    for (const c of this.cores) {
      c.view.frame(now, paused, draw && c.view.root.visible);
    }
  }

  /** The tint, the logical cores and the pipeline cells over each tile (redrawn when one of them changes). */
  private drawWash(cs: CoresSnap | undefined) {
    const ws = cs ? coretiles.washModels(cs, this.rate) : [];
    const sig = diewash.washSignature(ws);
    if (sig === this.sig) {
      return;
    }
    this.sig = sig;
    for (const w of this.washes) {
      diewash.clearWash(w);
    }
    for (const { hw, selected, models } of ws) {
      const tile = this.cores[hw]?.tile;
      if (!tile) {
        continue;
      }
      diewash.drawTileWash(this.washAt(hw), {
        T: this.T,
        q: tile.rect,
        models,
        selected,
        inorder: this.plan?.arch === 'inorder',
        lanes: Math.max(1, cs?.tiles[hw]?.width ?? 1),
      });
    }
    this.washes.forEach((_, k) => this.wearWash(k));
  }
}
