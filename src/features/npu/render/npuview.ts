import { Container, Graphics } from 'pixi.js';
import type { NpuSnap } from '@/worker/game/types';
import { NPU_MEM, NpuOp } from '@/core/sim/memmap';
import { box } from '@/core/render/ink';
import type { Theme } from '@/core/render/theme';
import * as diepulse from '../../cpu/render/die/diepulse';
import type { Pt, Rect } from '../../cpu/render/core/cpuplan';
import { npuFar, npuNear, NPU_KIND_COLOR } from './npuart';
import * as npuglyph from './npuglyph';
import { NpuPlayer, REPLAY_HOP_MS, replayStepMs } from './npuplayer';
import * as npuroute from './npuroute';
import type { NpuBlock } from './npuplan';
import { npuCover } from '@/core/render/accelart';
import * as npulayout from './npulayout';
import * as lodLib from '@/core/render/lod/lod';
import { RectCache } from '@/core/render/lod/lodrect';
import { cardCandidates, cardText } from '@/core/render/lod/lodcard';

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
/** How long a hop of a live launch's packet takes (ms): the card's own phases are far shorter than a frame. */
const LIVE_HOP_MS = 420;

export interface NpuScene {
  slot: string;
  visual: string;
  origin: { x: number; y: number };
}

interface CardView {
  slot: string;
  geo: npulayout.NpuGeo;
  root: Container;
  /** The die in card units (1 : 1) and the lid over it. */
  die: Container;
  cover: Container;
  glowG: Graphics;
  litG: Graphics;
  texts: Container;
  trailG: Graphics;
  packetG: Graphics;
  names: Container;
  subs: Container;
  cellTexts: Map<string, diepulse.CellTexts>;
  packets: diepulse.Packet[];
  trails: Map<string, diepulse.Trail>;
  glow: Map<string, { v: number; color: string }>;
  /** The step last sent along the wires (launch, phase, descriptor), so a packet leaves once. */
  sent: string;
  /** The glyph areas of the blocks, in die units. */
  areas: { b: NpuBlock; a: Rect }[];
  player: NpuPlayer;
  /** The CPU's latest access through the window, and when each kind last sent a packet along the wires (replay clock, ms). */
  touch: { store: boolean; reg: number; lo: number; hi: number; at: number } | null;
  sentAt: Map<string, number>;
  /** The look last drawn while the card sits idle, so a still card costs nothing. */
  sig: string;
}

/** How long a CPU access stays lit in the die (ms), the least gap between two packets of the same kind, and the longest stretch of card memory shown as one access (bytes). */
const TOUCH_MS = 900,
  HOST_GAP_MS = 140,
  TOUCH_SPAN = 256;

/** The blocks that draw a glyph, each with its glyph area (die units). */
const glyphAreas = (blocks: readonly NpuBlock[]): { b: NpuBlock; a: Rect }[] =>
  blocks.flatMap((b) => {
    const a = npuglyph.npuGlyphArea(b);
    return a ? [{ b, a }] : [];
  });

/** A route's hops, as the board's live layer lights the card's copper from them (`board/three/accelbus.ts`). */
export type TrafficHops = readonly { link: { from: string; to: string }; reverse: boolean }[];

/** The time a descriptor's packets take along their route (ms). */
function hopTime(show: npuglyph.NpuShow): number {
  if (!show.replay) {
    return LIVE_HOP_MS;
  }
  return show.phase === 'run' ? replayStepMs(show.step!) : REPLAY_HOP_MS;
}

/** Fades the text tiers of a card on screen. */
function showTiers(c: CardView, { ta, da, showText, showDetail }: ReturnType<typeof cardText>): void {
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
  onTraffic?: (slot: string, hops: TrafficHops) => void;
  private T: Theme | null = null;
  private cards: CardView[] = [];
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
  setScene(T: Theme, scene: NpuScene[]): void {
    this.T = T;
    for (const c of this.cards) {
      for (const ct of c.cellTexts.values()) {
        ct.clear();
      }
    }
    for (const ch of this.root.removeChildren()) {
      ch.destroy({ children: true });
    }
    this.cards = scene.map((s) => this.build(T, s));
    this.root.visible = this.cards.length > 0;
  }

  private build(T: Theme, s: NpuScene): CardView {
    const geo = npulayout.npuGeo(s.visual),
      { plan } = geo,
      root = new Container(),
      die = new Container(),
      plate = new Graphics();
    root.position.set(s.origin.x, s.origin.y);
    die.position.set(geo.origin.x, geo.origin.y);
    npuFar(plate, T, plan);
    const near = npuNear(T, plan);
    die.addChild(plate, near.wires, near.cells);
    const glowG = new Graphics(),
      litG = new Graphics(),
      texts = new Container(),
      trailG = new Graphics(),
      packetG = new Graphics();
    die.addChild(glowG, litG, texts, trailG, packetG, near.names, near.subs);
    const cover = npuCover(T, geo);
    root.addChild(die, cover);
    if (this.bare) {
      for (const n of [plate, near.wires, near.cells, near.names, near.subs, cover]) {
        n.renderable = false;
      }
    }
    this.root.addChild(root);
    return {
      slot: s.slot,
      geo,
      root,
      die,
      cover,
      glowG,
      litG,
      texts,
      trailG,
      packetG,
      names: near.names,
      subs: near.subs,
      cellTexts: new Map(),
      packets: [],
      trails: new Map(),
      glow: new Map(),
      sent: '',
      areas: glyphAreas(plan.blocks),
      player: new NpuPlayer(),
      touch: null,
      sentAt: new Map(),
      sig: '',
    };
  }

  /**
   * The CPU reached into a card's window (it moves every word itself, there is no DMA): a word of card memory (the weights going in, the result coming out)
   * or a register (DESC, COUNT, CMD written, STATUS polled). Told by the board's live layer for each access the die replays. The access lights its place in
   * the die, and a packet runs the wire it takes inside the card (npu/npuroute.ts `npuHostRoute`).
   */
  touch(slot: string, store: boolean, off: number): void {
    const c = this.cards.find((x) => x.slot === slot),
      { T } = this;
    if (!c || !T) {
      return;
    }
    const { now } = this,
      t = c.touch,
      mem = off >= NPU_MEM;
    if (mem) {
      const lo = (off - NPU_MEM) & ~3,
        hi = lo + 4;
      // accesses in a row of one kind, close together, are one stretch (a copy loop); only the newest stretch of it stays lit
      if (t && t.reg < 0 && t.store === store && now - t.at < 400 && lo <= t.hi + 64 && hi >= t.lo - 64) {
        const top = Math.max(t.hi, hi);
        c.touch = { store, reg: -1, lo: Math.max(Math.min(t.lo, lo), top - TOUCH_SPAN), hi: top, at: now };
      } else {
        c.touch = { store, reg: -1, lo, hi, at: now };
      }
    } else {
      c.touch = { store, reg: npuglyph.ctlRowOf(off), lo: 0, hi: 0, at: now };
    }
    c.sig = ''; // an idle card redraws
    const access: npuroute.HostAccess = `${mem ? 'mem' : 'reg'}-${store ? 'write' : 'read'}`;
    this.onTraffic?.(slot, npuroute.npuHostRoute(c.geo.plan, access));
    // (nothing is sent while the die is not drawn, or packets would pile up unseen)
    if (!c.die.visible || c.packets.length > 40 || now - (c.sentAt.get(access) ?? -1e9) < HOST_GAP_MS) {
      return;
    }
    c.sentAt.set(access, now);
    for (const h of npuroute.npuHostRoute(c.geo.plan, access)) {
      const o = { id: h.link.id, lanes: h.link.lanes, pts: h.link.pts as Pt[] };
      const color = store ? T.br : T.alu;
      const { packet, trail } = diepulse.packetOn(o, { reverse: h.reverse, t0: now, dur: 260, color });
      c.packets.push(packet);
      c.trails.set(h.link.id, trail);
    }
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
    for (const c of this.cards) {
      c.player.advance(step);
      const show = this.showOf(c);
      const pl = this.rects.place(c, c.root, lod?.view),
        on = pl.onScreen,
        z = lodLib.seenZoom(this.zoom, pl.focus),
        fade = lodLib.smooth(FADE_FROM, FADE_TO, z);
      c.root.visible = on;
      c.cover.alpha = 1 - fade;
      c.die.alpha = fade;
      c.die.visible = fade > 0.02;
      if (!c.die.visible || !on) {
        continue;
      }
      const text = cardText(z, { textZ: TEXT_Z, detailZ: DETAIL_Z }, { lod, id: `npu:${c.slot}` });
      showTiers(c, text);
      const { showText, showDetail } = text;
      // an idle card only needs a redraw when something it shows changes (the clock lane blinks every 160 ms)
      const still =
        !show ||
        (show.phase === 'idle' && !c.touch && c.packets.length === 0 && c.trails.size === 0 && c.glow.size === 0);
      const sig = still
        ? `${show ? `${show.cycles}|${show.count}|${show.done ? 1 : 0}${show.error ? 1 : 0}|${show.tiles.map((t) => (t ? 1 : 0)).join('')}|${show.acc.reduce((n, x) => (n * 31 + x) | 0, 7)}|${show.fill.reduce((n, x) => (n * 31 + Math.round(x * 16)) | 0, 5)}` : '-'}|${Math.floor(this.now / 160)}|${showText ? 1 : 0}${showDetail ? 1 : 0}`
        : '';
      if (still && sig === c.sig) {
        continue;
      }
      c.sig = sig;
      this.animate(T, c, show);
    }
  }

  /** What card `c` shows now: its player's frame, with the CPU's last touch on top while it fades (a touch that faded out is dropped). */
  private showOf(c: CardView): npuglyph.NpuShow | null {
    const base = c.player.show(this.now),
      fresh = c.touch ? 1 - (this.now - c.touch.at) / TOUCH_MS : 0;
    if (c.touch && fresh <= 0) {
      c.touch = null;
    }
    return base && c.touch
      ? { ...base, touch: { store: c.touch.store, reg: c.touch.reg, lo: c.touch.lo, hi: c.touch.hi, fresh } }
      : base;
  }

  /** The colour of a descriptor's packets: loads amber, products purple, the bias cyan, the relu pink, stores green. */
  private stepColor(T: Theme, op: number): string {
    const colors: Partial<Record<number, string>> = {
      [NpuOp.Load]: T.ld,
      [NpuOp.Bias]: T.alu,
      [NpuOp.Relu]: T.br,
      [NpuOp.Store]: T.st,
    };
    return colors[op] ?? T.mul;
  }

  /** The colour of the packets of a launch in the phase it is in. */
  private phaseColor(T: Theme, phase: npuglyph.NpuShow['phase'], op: number): string {
    if (phase === 'in') {
      return T.alu;
    }
    return phase === 'out' ? T.st : this.stepColor(T, op);
  }

  /** Send the step the launch has reached along its route: a packet on each wire in turn, in its colour (once per launch, phase and descriptor). */
  private fly(c: CardView, show: npuglyph.NpuShow): void {
    const { phase } = show;
    if (phase === 'idle') {
      c.sent = '';
      return;
    }
    const key = `${c.player.token}:${phase}:${show.index}`;
    if (c.sent === key) {
      return;
    }
    c.sent = key;
    const T = this.T!,
      op = show.step?.op ?? 0;
    if (phase === 'run' && !show.step) {
      return;
    }
    const route = npuroute.npuRoute(c.geo.plan, op, phase);
    if (route.length === 0) {
      return;
    }
    this.onTraffic?.(c.slot, route);
    const color = this.phaseColor(T, phase, op);
    const total = hopTime(show),
      sp = (total * 0.9) / route.length,
      dur = Math.max(sp * 1.1, 200);
    route.forEach((h, i) => {
      const o = { id: h.link.id, lanes: h.link.lanes, pts: h.link.pts as Pt[] };
      const { packet, trail } = diepulse.packetOn(o, { reverse: h.reverse, t0: this.now + i * sp, dur, color });
      c.packets.push(packet);
      c.trails.set(h.link.id, trail);
    });
  }

  /** The blocks the launch is in right now, and how strongly. */
  private active(show: npuglyph.NpuShow | null): Map<string, number> {
    const out = new Map<string, number>();
    if (!show || show.phase === 'idle') {
      return out;
    }
    if (show.phase === 'in' || show.phase === 'out') {
      out.set('host', 1);
      out.set('ctl', 1);
      if (show.phase === 'in') {
        out.set('desc', 0.5);
      }
      return out;
    }
    out.set('desc', 1);
    const op = show.step?.op ?? 0;
    const of = (...ids: string[]) => {
      for (const id of ids) {
        out.set(id, 1);
      }
    };
    if (op === NpuOp.Load) {
      of('cardmem', 'tiles');
    } else if (op === NpuOp.Matmul || op === NpuOp.Macc) {
      of('tiles', 'array');
    } else if (op === NpuOp.Bias) {
      of('cardmem', 'post');
    } else if (op === NpuOp.Relu) {
      of('array', 'post');
    } else if (op === NpuOp.Store) {
      of('array', 'post', 'cardmem');
    } else if (op === NpuOp.Layer) {
      of('cardmem', 'tiles', 'array', 'post');
    }
    return out;
  }

  /** The moving parts: packets on the wires, the glow of the blocks the launch is in, the lit parts and the numbers of the symbols. */
  private animate(T: Theme, c: CardView, show: npuglyph.NpuShow | null): void {
    const { now } = this;
    if (!show) {
      c.packets = [];
      c.trails.clear();
      c.sent = '';
    } else {
      this.fly(c, show);
    }
    const want = this.active(show),
      kind = (id: string) => c.geo.plan.blocks.find((b) => b.id === id)!.kind;
    for (const [id, k] of want) {
      c.glow.set(id, { v: Math.min(1, (c.glow.get(id)?.v ?? 0) + 0.25 * k), color: T[NPU_KIND_COLOR[kind(id)]] });
    }
    for (const [id, g] of c.glow) {
      if (!want.has(id)) {
        g.v *= 0.9;
        if (g.v < 0.02) {
          c.glow.delete(id);
        }
      }
    }
    const lit: { rect: Rect; color: string; a: number; ring: boolean }[] = [],
      used = new Set<string>();
    if (show) {
      for (const { b, a } of c.areas) {
        const live = npuglyph.npuLive(b, a, show);
        for (const l of live.lit) {
          if (l.a > 0) {
            lit.push({ rect: l.rect, color: T[l.color], a: l.a, ring: l.ring === true });
          }
        }
        let ct = c.cellTexts.get(b.id);
        if (!ct) {
          ct = new diepulse.CellTexts(c.texts);
          c.cellTexts.set(b.id, ct);
        }
        used.add(b.id);
        live.texts.forEach((x, n) =>
          ct!.line(n, { text: x.top, rect: x.rect, color: x.ink ? T.ink : T.on, fit: x.fit }),
        );
        ct.hideFrom(live.texts.length);
      }
    }
    for (const [id, ct] of c.cellTexts) {
      if (!used.has(id)) {
        ct.hideFrom(0);
      }
    }
    const byId = new Map(c.geo.plan.blocks.map((b) => [b.id, b]));
    const gg = c.glowG;
    gg.clear();
    for (const [id, g] of c.glow) {
      const b = byId.get(id);
      if (b) {
        box(gg, b.rect.x, b.rect.y, b.rect.w, b.rect.h, 3, {
          fill: g.color,
          fa: 0.14 * g.v,
          stroke: g.color,
          lw: 2.5,
          sa: 0.55 * g.v,
        });
      }
    }
    c.litG.clear();
    for (const l of lit) {
      box(
        c.litG,
        l.rect.x,
        l.rect.y,
        l.rect.w,
        l.rect.h,
        1.5,
        l.ring ? { stroke: l.color, lw: 1.5, sa: l.a } : { fill: l.color, fa: l.a },
      );
    }
    diepulse.drawTrails(c.trailG, c.trails, { now, zoom: 1 });
    c.packets = diepulse.drawPackets(c.packetG, c.packets, { now, zoom: 1, ink: T.ink });
  }
}
