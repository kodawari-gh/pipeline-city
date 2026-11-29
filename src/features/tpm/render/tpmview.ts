import { Container } from 'pixi.js';
import type { TpmView as TpmSnap } from '../sim/tpm';
import type { Theme } from '@/core/render/theme';
import * as tpmbuild from './tpmbuild';
import * as tpmanim from './tpmanim';
import { drawGuardLock, lockBadge } from './tpmlock';
import * as lodMod from '@/core/render/lod/lod';
import { RectCache } from '@/core/render/lod/lodrect';
import { cardCandidates, cardText } from '@/core/render/lod/lodcard';

// The secure module of the board, alive (docs/ACCEL.md "TPM"). Seen from afar it is the lid of a small daughterboard, with a padlock closed on it while
// protected mode is on. Zoomed in, the lid fades away like a card's shroud and the die shows through, drawn in the CPU die's style (tpm/tpmart.ts): the
// registers with the words the CPU wrote, the sequencer on its state, the hash engine counting words, the quote engine's shift register, the sealed
// values in their slots, the bus master on the RAM bus, the range guard with its window on a ruler over RAM. A command runs as packets along the
// die's own routed wires (tpm/tpmroute.ts); one that finished before the player looked is replayed in slow motion (tpm/tpmplayer.ts).

// Zoom levels (board scale: the die is only a few hundred board units across, so they sit above the cards'): the lid fades over the band every chip uses (`dieShow`), the traces and
// symbols come with it, the names at 2.2, the second lines at 3.4.
const TEXT_Z = lodMod.DEVICE_LOD.tpm.text,
  DETAIL_Z = lodMod.DEVICE_LOD.tpm.detail;

export type { TpmScene } from './tpmbuild';

export class TpmView {
  readonly root = new Container();
  private T: Theme | null = null;
  private modules: tpmbuild.ModuleView[] = [];
  private zoom = 1;
  private readonly rects = new RectCache();
  /** The replay's own clock (ms): packets and lights run on it. */
  private now = 0;
  private lastWall = 0;

  /**
   * `bare`: the 3D view's (three/chips3d.ts): the module's real chip stands for the lid, so the lid is not drawn, and the padlock is the status LED
   * the 3D module carries, lit red while protected mode is on (`tpmLed`). The die still fades in over the chip up close.
   */
  constructor(private readonly bare = false) {
    this.root.visible = false;
  }

  /** The modules of a new scene. */
  setScene(T: Theme, scene: tpmbuild.TpmScene[]): void {
    this.T = T;
    for (const m of this.modules) {
      for (const ct of m.cellTexts.values()) {
        ct.clear();
      }
    }
    for (const ch of this.root.removeChildren()) {
      ch.destroy({ children: true });
    }
    this.modules = scene.map((s) => {
      const m = tpmbuild.buildModule(T, s, this.bare);
      this.root.addChild(m.root);
      return m;
    });
    this.root.visible = this.modules.length > 0;
  }

  setZoom(z: number): void {
    this.zoom = z;
  }

  /** The newest snapshot of the module. */
  update(tpm: TpmSnap | undefined): void {
    for (const m of this.modules) {
      m.player.feed(tpm);
    }
  }

  /** The modules in view that want their counters, for the detail budget (live.ts). */
  candidates(view: lodMod.LodRect): lodMod.Candidate[] {
    return cardCandidates(
      { kind: 'tpm', cards: this.modules, rects: this.rects },
      { view, zoom: this.zoom, detailZ: DETAIL_Z },
    );
  }

  /** Per frame. `inner` is false while the case's exterior covers the board (nothing to draw). `lod`: the view, and who may show counters; a module out of view is not drawn. */
  frame(dt: number, inner: boolean, { paused = false, lod }: lodMod.FrameOpts = {}): void {
    this.root.visible = inner && this.modules.length > 0;
    if (!this.root.visible || !this.T) {
      return;
    }
    // a paused game has no game time, but a replay still plays: it runs on the wall clock then
    const wall = performance.now(),
      wdt = Math.min(0.1, Math.max(0, (wall - this.lastWall) / 1000));
    this.lastWall = wall;
    const step = (paused ? wdt : dt) * 1000;
    this.now += step;
    const { T } = this;
    for (const m of this.modules) {
      m.player.advance(step);
      const show = m.player.show(this.now);
      lockBadge(T, m, show);
      const pl = this.rects.place(m, m.root, lod?.view),
        on = pl.onScreen,
        z = lodMod.seenZoom(this.zoom, pl.focus),
        fade = lodMod.dieShow(z, m.geo.die.w);
      m.root.visible = on;
      m.cover.alpha = 1 - fade;
      // (the LED is a light on the module: it stays lit up close)
      m.badge.alpha = this.bare ? 1 : 1 - fade;
      m.die.alpha = fade;
      m.die.visible = fade > 0.02;
      if (!m.die.visible || !on) {
        continue;
      }
      const { ta, da, showText, showDetail } = cardText(
        z,
        { textZ: TEXT_Z, detailZ: DETAIL_Z },
        { lod, id: `tpm:${m.slot}` },
      );
      m.names.visible = showText;
      m.texts.visible = showText;
      m.names.alpha = ta;
      m.texts.alpha = ta;
      m.subs.visible = showDetail;
      m.subs.alpha = da;
      tpmanim.animate(m, show, { T, now: this.now });
      const sig = tpmanim.frameSig(show, this.now, { text: showText, detail: showDetail });
      if (sig === m.sig) {
        continue;
      }
      m.sig = sig;
      drawGuardLock(T, m, show);
    }
  }
}
