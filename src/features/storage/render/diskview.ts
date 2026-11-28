import * as PIXI from 'pixi.js';
import type { StorageSnap } from '@/worker/game/types';
import type { Theme } from '@/core/render/theme';
import * as lodBands from '@/core/render/lod/lod';
import { RectCache } from '@/core/render/lod/lodrect';
import { cardCandidates, cardText } from '@/core/render/lod/lodcard';
import * as nodes from './disknodes';
import { redraw, showTiers } from './diskpaint';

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
  setScene(T: Theme, scene: nodes.DiskScene[]): void {
    this.T = T;
    for (const ch of this.root.removeChildren()) {
      ch.destroy({ children: true });
    }
    this.drives = scene.map((s) => nodes.buildDrive(T, s));
    for (const d of this.drives) {
      this.root.addChild(d.root);
    }
    this.root.visible = this.drives.length > 0;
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
    if (this.T) {
      redraw(this.T, d, { stepMs, detail: text.showDetail, archOn: arch > 0.02 });
    }
  }
}
