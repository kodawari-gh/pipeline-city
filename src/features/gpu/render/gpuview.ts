/* oxlint-disable import/max-dependencies -- the view puts the card's parts together: one import for each */
import * as pixi from 'pixi.js';
import type { DeviceSnap, GpuSnap } from '@/worker/game/types';
import { scrubCursor, scrubRange, scrubShown, scrubTarget } from '@/app/scrub';
import type { Theme } from '@/core/render/theme';
import { fanBank } from '@/core/render/fanmotor';
import * as lodApi from '@/core/render/lod/lod';
import { RectCache } from '@/core/render/lod/lodrect';
import { cardCandidates, cardText } from '@/core/render/lod/lodcard';
import { DETAIL_Z, FADE_FROM, FADE_TO, FAN_FULL, TEXT_Z, TURNS_TO_SPEED, cardSpins, fanTurns } from './card/base';
import { buildCard } from './card/build';
import { drawCard } from './card/draw';
import { lightCard } from './card/lit';
import { moveCard } from './card/motion';
import type { CardView, GpuCardScene } from './card/state';
import type { TrafficHops } from './card/types';

export { PHASE_TEXT, along, cardSpins, fanTurns, kindColor } from './card/base';
export type { GpuCardScene } from './card/state';
export type { TrafficHops } from './card/types';

// The graphics cards of the board, alive (docs/ACCEL.md "Art as built"). Along the top edge the fans spin, at a speed that follows the card's
// temperature and load. Zoomed in, the shroud fades away like an x-ray and the die shows through: the lanes lit by the execution mask (the idle
// ones dark: divergence), the vector registers, the memory banks with the addresses queued on each (a conflict serves them one round at a time),
// the mask stack, the program counter and the instruction on show. The picture is a slow-motion replay of the snapshot's last instructions
// (gpuplayer.ts), like the die view's, and it moves the way the die's does (die/diepulse.ts): an instruction is packets running along the die's own
// wires, in its colour, the wires stay lit behind it, the block it has reached glows, the program counter, the word fetched and the decoder show what
// they hold. Everything below the fans is drawn only when something changes.

/** The fans: on whatever the zoom, while the card is in view (the motors run for every card, in view or not, so the speed other views read (the airflow lens) is always the card's real one). */
function spinFans(c: CardView, dt: number, on: boolean): void {
  const target = c.snap && c.spin ? fanTurns(c.fan, c.snap.phase !== 'idle') * TURNS_TO_SPEED : 0;
  let speed = 0;
  for (const f of c.fans) {
    speed = f.motor.step(dt, target);
    if (on) {
      f.fan.spin(speed * dt * 0.8, Math.min(1, speed / (FAN_FULL * TURNS_TO_SPEED)));
    }
  }
  fanBank.set(`gpu:${c.slot}`, speed);
}

/** Tell the Trace panel the range and the cycle shown of the card it names. */
function publishScrub(c: CardView): void {
  const hi = Math.floor(c.player.span),
    old = scrubRange.peek(),
    sh = Math.round(c.player.cycle);
  if (!old || old.lo !== 0 || old.hi !== hi) {
    scrubRange.value = hi > 0 ? { lo: 0, hi } : null;
  }
  if (sh !== scrubShown.peek()) {
    scrubShown.value = sh;
  }
}

/**
 * Advance the card's replay. A paused game can be scrubbed: the Trace panel names a cycle of this card's last instructions and the card shows the
 * machine at it. True while the card is held on such a cycle.
 */
function replayTick(c: CardView, dt: number, paused: boolean): boolean {
  const mine = scrubTarget.peek() === `gpu:${c.slot}`,
    cur = mine ? scrubCursor.peek() : null;
  if (cur === null) {
    if (c.player.scrubbed) {
      c.player.resume();
    }
    c.tick = c.player.advance(dt, paused);
  } else {
    c.tick = c.player.seek(0, cur);
  }
  if (mine) {
    publishScrub(c);
  }
  return cur !== null;
}

/** Names and counters fade in over a short band (no pop). */
function fadeTexts(c: CardView, z: number, lod: lodApi.CardLod | undefined) {
  const { ta, da, showText, showDetail } = cardText(
    z,
    { textZ: TEXT_Z, detailZ: DETAIL_Z },
    { lod, id: `gpu:${c.slot}` },
  );
  for (const n of [c.names, c.linkText, c.texts]) {
    n.visible = showText;
    n.alpha = ta;
  }
  for (const n of [c.subs, c.ctrText, c.memText]) {
    n.visible = showDetail;
    n.alpha = da;
  }
  return { showText, showDetail };
}

/** What the drawn state of a card depends on: a redraw is only asked for when this changes (or when a text starts to show). */
function drawSig(c: CardView, { showText, showDetail }: { showText: boolean; showDetail: boolean }): string {
  const t = c.tick,
    s = c.snap;
  return `${t.index}|${t.round}|${Math.round(t.progress * 6)}|${t.step?.mask ?? -1}|${s?.phase ?? '-'}|${s?.stack.length ?? 0}|${s ? s.stats.cycles : -1}|${s?.launches ?? 0}|${showText ? 1 : 0}${showDetail ? 1 : 0}`;
}

export class GpuView {
  readonly root = new pixi.Container();
  /** A route is sent (a launch crossing the host link, a load or store reaching card memory): the card's slot and the hops, for the copper lit on the PCB. */
  onTraffic?: (slot: string, hops: TrafficHops) => void;
  private T: Theme | null = null;
  private cards: CardView[] = [];
  private zoom = 1;
  private readonly rects: RectCache;
  /** The replay's own clock (ms): packets and glows run on it. */
  private now = 0;
  private lastWall = 0;

  /**
   * `bare`: the 3D view's (three/chips3d.ts): only what moves is drawn. The still die and its names are the card's baked face there, the shroud and
   * the fans its model; they stay in the tree, not drawn, so the card's rect (`RectCache`) is the same. A card is read where the view is on it, as
   * the 3D card's swing.
   */
  constructor(private readonly bare = false) {
    this.rects = new RectCache(bare);
    this.root.visible = false;
  }

  /** The graphics cards of a new scene (board space origin of each card's PCB). */
  setScene(T: Theme, scene: GpuCardScene[]): void {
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
      const card = buildCard(T, s, this.bare);
      this.root.addChild(card.root);
      return card;
    });
    this.root.visible = this.cards.length > 0;
  }

  setZoom(z: number): void {
    this.zoom = z;
  }

  /** The newest snapshot: each card's insides, and the devices for the temperatures that drive the fans. */
  update(gpus: GpuSnap[] | undefined, devices: DeviceSnap[] | undefined, live = true): void {
    for (const c of this.cards) {
      const g = gpus?.find((x) => x.slot === c.slot);
      c.snap = g;
      c.player.feed(g);
      const d = devices?.find((x) => x.slot === c.slot);
      c.fan = d?.fan ?? 0;
      c.spin = cardSpins(live, d);
    }
  }

  /** The cards in view that want their counters, for the detail budget (live.ts). */
  candidates(view: lodApi.LodRect): lodApi.Candidate[] {
    return cardCandidates(
      { kind: 'gpu', cards: this.cards, rects: this.rects },
      { view, zoom: this.zoom, detailZ: DETAIL_Z },
    );
  }

  /** Per frame. `inner` is false while the case's exterior covers the board (nothing to draw). `lod`: the view, and who may show counters; a card out of view is not drawn (its fans stop with it). */
  // (the rest tuple: every card view of `live/frame.ts` takes these positions)
  frame(dt: number, inner: boolean, ...[paused = false, lod]: [paused?: boolean, lod?: lodApi.CardLod]): void {
    this.root.visible = inner && this.cards.length > 0;
    if (!this.root.visible || !this.T) {
      return;
    }
    // a paused game has no game time, but a card that is stepped still has to move: its packets and lights run on the wall clock then
    const wall = performance.now(),
      wdt = Math.min(0.1, Math.max(0, (wall - this.lastWall) / 1000));
    this.lastWall = wall;
    this.now += (paused ? wdt : dt) * 1000;
    for (const c of this.cards) {
      this.frameCard(this.T, c, { dt, paused, lod });
    }
  }

  private frameCard(
    T: Theme,
    c: CardView,
    { dt, paused, lod }: { dt: number; paused: boolean; lod: lodApi.CardLod | undefined },
  ): void {
    const pl = this.rects.place(c, c.root, lod?.view),
      on = pl.onScreen,
      // the zoom the card is seen at (by its size and its distance from the centre): the view of its memory lens reads it
      z = lodApi.seenZoom(this.zoom, pl.focus),
      fade = lodApi.smooth(FADE_FROM, FADE_TO, z);
    c.root.visible = on;
    spinFans(c, dt, on);
    const frozen = replayTick(c, dt, paused);
    c.cover.alpha = 1 - fade;
    c.inner.alpha = fade;
    c.inner.visible = fade > 0.02;
    if (!c.inner.visible || !on) {
      c.lens.hide();
      return;
    }
    const shown = fadeTexts(c, z, lod);
    moveCard(T, c, { now: this.now, frozen, onTraffic: this.onTraffic });
    lightCard(T, c, { now: this.now, seen: z });
    const sig = drawSig(c, shown);
    if (sig === c.sig) {
      return;
    }
    c.sig = sig;
    drawCard(T, c);
  }
}
