// The washes of a multicore die's core tiles (diemulti.ts): when each is made, how much of it shows and when it is redrawn.

import * as pixi from 'pixi.js';
import { effect } from '@preact/signals';
import { traceOpen } from '@/app/scrub';
import type { Theme } from '@/core/render/theme';
import type { CoresSnap } from '../../sim/pipesnap';
import * as coretiles from '../core/coretiles';
import * as corestats from '../core/corestats';
import type { CoreTile } from '../core/coreplan';
import * as diewash from './diewash';
import type { Wash } from './diewashtypes';

/** What the washes are drawn over. */
export interface WashedDie {
  T: Theme;
  /** The core tiles, in hardware core order. */
  tiles: CoreTile[];
  /** The die is an in-order CPU. */
  inorder: boolean;
}

export class TileWashes {
  /** The wash of each tile (its own container, so a tile far from the centre of the view fades by its own distance). */
  readonly washLayer = new pixi.Container();
  /** The core badges and borders of the tiles: they stay when the wash has faded, so a core you zoomed into still says which it is. */
  readonly tagLayer = new pixi.Container();
  private washes: Wash[] = [];
  /** How much of itself each tile keeps in the core view (1: all; a tile away from the centre of the view fades out when only the core in focus should show). */
  private keep: number[] = [];
  private ringOn = false;
  /** How much of its wash each tile still wears (1: all). */
  private washA: number[] = [];
  private rateOf = new corestats.CoreRateTracker();
  private rate: corestats.CoreRate[] = [];
  private sig = '';

  constructor() {
    // the ring marks the core the Trace panel follows: it shows only while the panel is open
    effect(() => {
      const on = traceOpen.value;
      for (const w of this.washes) {
        w.ring.visible = on;
      }
      this.ringOn = on;
    });
  }

  clear(): void {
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

  /** Tile `k` wears `a` of its wash, and the core view keeps `keep` of the tile. */
  wear(k: number, a: number, keep: number): void {
    this.washA[k] = a;
    this.keep[k] = keep;
    this.wearWash(k);
  }

  /** A new snapshot: the tint, the logical cores and the pipeline cells over each tile (redrawn when one of them changes). */
  update(cs: CoresSnap | undefined, die: WashedDie): void {
    this.rate = this.rateOf.update(cs?.stats);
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
      const tile = die.tiles[hw];
      if (!tile) {
        continue;
      }
      diewash.drawTileWash(this.washAt(hw), {
        T: die.T,
        q: tile.rect,
        models,
        selected,
        inorder: die.inorder,
        lanes: Math.max(1, cs?.tiles[hw]?.width ?? 1),
      });
    }
    for (const k of this.washes.keys()) {
      this.wearWash(k);
    }
  }

  /** The wash and the tags (border, badges, selection ring) of tile `k`, made when first drawn. */
  private washAt(k: number): Wash {
    let w = this.washes[k];
    if (!w) {
      const box = new pixi.Container(),
        g = new pixi.Graphics(),
        texts = new pixi.Container();
      box.addChild(g, texts);
      this.washLayer.addChild(box);
      const tag = new pixi.Container(),
        badge = new pixi.Graphics(),
        tagTexts = new pixi.Container(),
        ring = new pixi.Graphics();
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
}
