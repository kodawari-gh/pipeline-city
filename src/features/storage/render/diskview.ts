import * as PIXI from 'pixi.js';
import type { StorageSnap } from '@/worker/game/types';
import type { Theme } from '@/core/render/theme';
import { DiskPlay } from './diskplay';
import type { Rect } from '../../cpu/render/core/cpuplan';
import * as lodBands from '@/core/render/lod/lod';
import * as diskArt from './diskart';
import * as diskFloor from './diskfloor';
import * as planCells from './diskplan';
import type { DriveKind } from './drives';
import { RectCache } from '@/core/render/lod/lodrect';
import { cardCandidates, cardText } from '@/core/render/lod/lodcard';
import * as nodes from './disknodes';
import { counters, repaint, showTiers, spinSpeed, stillSig } from './diskpaint';

// The drives of the board with their insides (docs/render/lod.md, docs/OS.md "The filesystem ledger"). Zoomed out the casing shows (drivecasing.ts) with a fill bar
// on it. Zoomed in the casing fades to a cutaway drawn in the CPU die's style: the capacity map, one cell per block group coloured by what it holds (OS,
// spool, programs, each client's datasets, lost, bad, free); deeper the architecture of the tier (a platter and a head arm that seeks to the block in use;
// a controller with one channel to four NAND dies; an NVMe with four channels to eight dies and queue lanes) with the wear of each group shaded on the dies;
// and, for the drives nearest the view centre (the shared counter budget), the extent list, a legend by owner, the wear and the queue. A drive that is not
// mounted shows its data dimmed; a burnt one shows every dataset lost. What the drive's commands make it do is replayed step by step: packets along the links, the blocks and the die cell at work, the arm seeking (diskplayer.ts).

const [FADE_FROM, FADE_TO] = lodBands.DEVICE_LOD.disk.fade,
  TEXT_Z = lodBands.DEVICE_LOD.disk.text,
  DETAIL_Z = lodBands.DEVICE_LOD.disk.detail,
  ARCH_Z = lodBands.DEVICE_LOD.disk.arch;
/** The capacity the cutaway of each tier is planned for, in KB. */
const PICTURE_KB: Record<DriveKind, number> = { hdd: 96, 'ssd-sata': 64, 'ssd-nvme': 128 };

export interface DiskScene {
  slot: string;
  deviceId: string;
  kind: DriveKind;
  body: Rect;
}

/** What shows of a drive this frame. */
interface Shown {
  stepMs: number;
  detail: boolean;
  archOn: boolean;
}

export class DiskView {
  readonly root = new PIXI.Container();
  private T: Theme | null = null;
  private drives: nodes.DriveView[] = [];
  private zoom = 1;
  private readonly rects = new RectCache();
  private now = 0;
  private lastWall = 0;

  constructor() {
    this.root.visible = false;
  }

  /** The drives of a new scene. */
  setScene(T: Theme, scene: DiskScene[]): void {
    this.T = T;
    for (const ch of this.root.removeChildren()) {
      ch.destroy({ children: true });
    }
    this.drives = scene.map((s) => this.build(T, s));
    this.root.visible = this.drives.length > 0;
  }

  private build(T: Theme, s: DiskScene): nodes.DriveView {
    const { w, h } = s.body,
      cells = Math.ceil((PICTURE_KB[s.kind] * 1024) / 256 / planCells.CELL_BLOCKS),
      plan = diskFloor.diskPlan(s.kind, { w, h }, cells);
    const root = new PIXI.Container(),
      art = diskArt.diskStatic(T, s.kind, plan);
    root.position.set(s.body.x, s.body.y);
    // an invisible rectangle gives the node its bounds (the LoD places it by them)
    const hit = new PIXI.Graphics().rect(0, 0, w, h).fill({ color: '#000000', alpha: 0 });
    const bar = new PIXI.Graphics(),
      cutaway = nodes.cutawayNodes(art),
      counterTier = nodes.panelNodes(T, h);
    root.addChild(hit, bar, cutaway.cut, counterTier.panel);
    this.root.addChild(root);
    return {
      slot: s.slot,
      deviceId: s.deviceId,
      kind: s.kind,
      body: s.body,
      plan,
      root,
      bar,
      ...cutaway,
      ...counterTier,
      spin: 0,
      names: art.near.names,
      subs: art.near.subs,
      snap: null,
      cells: [],
      play: new DiskPlay(),
      sig: '',
      panelSig: '',
    };
  }

  setZoom(z: number): void {
    this.zoom = z;
  }

  /** The newest storage snapshots. */
  update(storage: readonly StorageSnap[] | undefined): void {
    for (const d of this.drives) {
      d.snap = storage?.find((s) => s.deviceId === d.deviceId) ?? null;
      if (d.snap) {
        const { cmds, capacityBytes, headLba } = d.snap;
        d.play.ingest(d, { cmds, totalBlocks: capacityBytes / 256, headLba });
      }
    }
  }

  /** The drives in view that want their counters, for the detail budget (live.ts). */
  candidates(view: lodBands.LodRect): lodBands.Candidate[] {
    return cardCandidates(
      { kind: 'disk', cards: this.drives, rects: this.rects },
      { view, zoom: this.zoom, detailZ: DETAIL_Z },
    );
  }

  /** Per frame. `inner` is false while the case's exterior covers the board. A drive out of view is not drawn. */
  frame(dt: number, inner: boolean, { paused = false, lod }: lodBands.FrameOpts = {}): void {
    this.root.visible = inner && this.drives.length > 0;
    if (!this.root.visible || !this.T) {
      return;
    }
    const wall = performance.now(),
      wdt = Math.min(0.1, Math.max(0, (wall - this.lastWall) / 1000));
    this.lastWall = wall;
    const step = (paused ? wdt : dt) * 1000;
    this.now += step;
    for (const d of this.drives) {
      this.show(d, step, lod);
    }
  }

  /** Places one drive in its level of detail, then draws what shows of it. */
  private show(d: nodes.DriveView, stepMs: number, lod: lodBands.CardLod | undefined): void {
    const pl = this.rects.place(d, d.root, lod?.view),
      on = pl.onScreen,
      z = lodBands.seenZoom(this.zoom, pl.focus),
      fade = lodBands.smooth(FADE_FROM, FADE_TO, z),
      arch = lodBands.bandAlpha(z, lodBands.onBand(ARCH_Z));
    d.root.visible = on;
    const s = d.snap;
    d.bar.alpha = 1 - fade;
    d.bar.visible = on && fade < 0.98 && Boolean(s);
    d.cut.alpha = fade;
    d.cut.visible = on && fade > 0.02 && Boolean(s);
    if (!on || !s) {
      return;
    }
    const text = cardText(z, { textZ: TEXT_Z, detailZ: DETAIL_Z }, { lod, id: `disk:${d.slot}` });
    showTiers(d, arch, text);
    this.redraw(d, s, { stepMs, detail: text.showDetail, archOn: arch > 0.02 });
  }

  private redraw(d: nodes.DriveView, s: StorageSnap, { stepMs, detail, archOn }: Shown): void {
    const T = this.T!;
    // the arm is where the commands put it
    const head = d.play.track;
    const sig = stillSig(s, head, archOn);
    if (sig !== d.sig) {
      d.sig = sig;
      repaint(T, d, s);
    }
    if (d.plan.platter) {
      // a hard disk that is on keeps turning, faster while it works
      d.spin += spinSpeed(s) * (stepMs / 1000);
      diskArt.drawSpin(d.spinG, T, { plan: d.plan, angle: d.spin, busy: s.busy });
    }
    if (archOn || d.play.busy) {
      d.play.frame(stepMs, { T, kind: d.kind, plan: d.plan }, d);
    }
    if (detail) {
      counters(T, d, s);
    }
  }
}
