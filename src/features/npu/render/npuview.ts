import { Container } from 'pixi.js';
import type { NpuSnap } from '@/worker/game/types';
import type { Theme } from '@/core/render/theme';
import * as lodLib from '@/core/render/lod/lod';
import { RectCache } from '@/core/render/lod/lodrect';
import { cardCandidates, cardText } from '@/core/render/lod/lodcard';
import * as npucard from './npucard';
import * as flight from './npuflight';
import { drawCard, stillSig } from './npudraw';

export type { NpuScene } from './npucard';

// The AI cards of the board, alive (docs/ACCEL.md "NPU internal view"). Seen from afar a card is a lid over its die. Zoomed in, the lid fades away like a
// graphics card's shroud and the die shows through, drawn in the CPU die's style (npu/npuart.ts): the control registers with the words the CPU wrote, the
// descriptor queue with the row being run, the tile registers filling, the array of multiply-accumulate cells with the data pulsing right and down and
// the sums they hold, the bias and relu stage, the ruler of card memory with the windows a step reads and writes. A descriptor runs as packets along
// the die's own routed wires (npu/npuroute.ts); a launch that finished before the player looked is replayed in slow motion (npu/npuplayer.ts).

// Zoom levels (board scale; the die is 1200 to 1600 units across): the lid fades 0.4 -> 0.7, the traces and symbols come with it, the names at 0.75, the
// second lines and the sums in the cells at 1.5.
const [FADE_FROM, FADE_TO] = lodLib.DEVICE_LOD.npu.fade,
  TEXT_Z = lodLib.DEVICE_LOD.npu.text,
  DETAIL_Z = lodLib.DEVICE_LOD.npu.detail;

/** Fades the text tiers of a card on screen. */
function showTiers(c: npucard.CardView, { ta, da, showText, showDetail }: ReturnType<typeof cardText>): void {
  c.names.visible = showText;
  c.texts.visible = showText;
  c.names.alpha = ta;
  c.texts.alpha = ta;
  c.subs.visible = showDetail;
  c.subs.alpha = da;
}

export class NpuCardView {
  readonly root = new Container();
  /** A route is sent (a launch crossing the host link, a descriptor reaching card memory, the CPU's word into it): the card's slot and the hops, for the copper lit on the PCB. */
  onTraffic?: (slot: string, hops: flight.TrafficHops) => void;
  private T: Theme | null = null;
  private cards: npucard.CardView[] = [];
  private zoom = 1;
  private readonly rects: RectCache;
  /** The replay's own clock (ms): packets and lights run on it. */
  private now = 0;
  private lastWall = 0;

  /**
   * `bare`: the 3D view's (three/chips3d.ts): only what moves is drawn; the still die and its names are the card's baked face there, the blower its
   * lid. A card is read where the view is on it, as the 3D card's swing.
   */
  constructor(private readonly bare = false) {
    this.rects = new RectCache(bare);
    this.root.visible = false;
  }

  /** The cards of a new scene. */
  setScene(T: Theme, scene: npucard.NpuScene[]): void {
    this.T = T;
    for (const c of this.cards) {
      for (const ct of c.cellTexts.values()) {
        ct.clear();
      }
    }
    for (const ch of this.root.removeChildren()) {
      ch.destroy({ children: true });
    }
    this.cards = scene.map((s) => {
      const card = npucard.buildCard(T, s, this.bare);
      this.root.addChild(card.root);
      return card;
    });
    this.root.visible = this.cards.length > 0;
  }

  /**
   * The CPU reached into a card's window (it moves every word itself, there is no DMA): a word of card memory (the weights going in, the result coming out)
   * or a register (DESC, COUNT, CMD written, STATUS polled). Told by the board's live layer for each access the die replays. The access lights its place in
   * the die, and a packet runs the wire it takes inside the card (npu/npuroute.ts `npuHostRoute`).
   */
  touch(slot: string, store: boolean, off: number): void {
    const c = this.cards.find((x) => x.slot === slot),
      { T, now } = this;
    if (!c || !T) {
      return;
    }
    const sent = flight.noteTouch(c, { store, off, now });
    this.onTraffic?.(slot, sent.route);
    flight.sendHost(c, sent, { color: store ? T.br : T.alu, now });
  }

  setZoom(z: number): void {
    this.zoom = z;
  }

  /** The newest snapshot of the cards. */
  update(npus: NpuSnap[] | undefined): void {
    for (const c of this.cards) {
      c.player.feed(npus?.find((x) => x.slot === c.slot));
    }
  }

  /** The cards in view that want their counters, for the detail budget (live.ts). */
  candidates(view: lodLib.LodRect): lodLib.Candidate[] {
    return cardCandidates(
      { kind: 'npu', cards: this.cards, rects: this.rects },
      { view, zoom: this.zoom, detailZ: DETAIL_Z },
    );
  }

  /** Per frame. `inner` is false while the case's exterior covers the board (nothing to draw). `lod`: the view, and who may show counters; a card out of view is not drawn. */
  frame(dt: number, inner: boolean, { paused = false, lod }: lodLib.FrameOpts = {}): void {
    this.root.visible = inner && this.cards.length > 0;
    const { T } = this;
    if (!this.root.visible || !T) {
      return;
    }
    // a paused game has no game time, but a replay still plays: it runs on the wall clock then
    const wall = performance.now(),
      wdt = Math.min(0.1, Math.max(0, (wall - this.lastWall) / 1000));
    this.lastWall = wall;
    const step = (paused ? wdt : dt) * 1000;
    this.now += step;
    for (const c of this.cards) {
      c.player.advance(step);
      this.cardFrame(T, c, lod);
    }
  }

  /** One card's frame: how far its lid has faded, which of its words show, and what moves on it. */
  private cardFrame(T: Theme, c: npucard.CardView, lod: lodLib.FrameOpts['lod']): void {
    const { now } = this,
      show = flight.showOf(c, now),
      pl = this.rects.place(c, c.root, lod?.view),
      on = pl.onScreen,
      z = lodLib.seenZoom(this.zoom, pl.focus),
      fade = lodLib.smooth(FADE_FROM, FADE_TO, z);
    c.root.visible = on;
    c.cover.alpha = 1 - fade;
    c.die.alpha = fade;
    c.die.visible = fade > 0.02;
    if (!c.die.visible || !on) {
      return;
    }
    const text = cardText(z, { textZ: TEXT_Z, detailZ: DETAIL_Z }, { lod, id: `npu:${c.slot}` });
    showTiers(c, text);
    const { showText, showDetail } = text;
    const sig = stillSig(c, show, { now, showText, showDetail });
    if (sig !== '' && sig === c.sig) {
      return;
    }
    c.sig = sig;
    this.animate(T, c, show);
  }

  /** The moving parts: a new step leaves along its route, then the card is drawn. */
  private animate(T: Theme, c: npucard.CardView, show: ReturnType<typeof flight.showOf>): void {
    const { now } = this;
    if (show) {
      const route = flight.newRoute(c, show);
      if (route) {
        this.onTraffic?.(c.slot, route);
        flight.sendRoute(c, route, { T, show, now });
      }
    } else {
      c.packets = [];
      c.trails.clear();
      c.sent = '';
    }
    drawCard(c, show, { T, now });
  }
}
