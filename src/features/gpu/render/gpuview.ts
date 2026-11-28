import * as pixi from 'pixi.js';
import type { DeviceSnap, GpuSnap } from '@/worker/game/types';
import { scrubCursor, scrubRange, scrubShown, scrubTarget } from '@/app/scrub';
import type { GpuStep, GpuStepKind } from '../sim/isa/ref';
import { box, label } from '@/core/render/ink';
import type { Theme } from '@/core/render/theme';
import { EdgeFan } from '../../room/render/desk/props/case';
import { FanMotor, fanBank } from '../../../core/render/fanmotor';
import { gpuCover } from '@/core/render/accelart';
import type { Pt } from '../../cpu/render/core/cpuplan';
import { gpuFar, gpuNear } from './gpuart';
import { aluUnitOf, gpuGlyphArea, gpuGlyphLive, gpuHostLive, laneUnits } from './glyph';
import * as gpuroute from './plan/gpuroute';
import * as diepulse from '../../cpu/render/die/diepulse';
import { CYCLES_PER_SEC } from '../../cpu/render/die/diemotion';
import * as gpulayout from './gpulayout';
import type { Rect } from '../../board/render/layout/layout';
import * as gpuplayer from './plan/gpuplayer';
import { dramCellRect, dramFill, gpuLensRows, gpuMemLive } from './gpumem';
import { GpuLensView } from './gpulensview';
import type { GpuBlock } from './plan/gpuplan';
import * as lodApi from '@/core/render/lod/lod';
import { RectCache } from '@/core/render/lod/lodrect';
import { cardCandidates, cardText } from '@/core/render/lod/lodcard';

// The graphics cards of the board, alive (docs/ACCEL.md "Art as built"). Along the top edge the fans spin, at a speed that follows the card's
// temperature and load. Zoomed in, the shroud fades away like an x-ray and the die shows through: the lanes lit by the execution mask (the idle
// ones dark: divergence), the vector registers, the memory banks with the addresses queued on each (a conflict serves them one round at a time),
// the mask stack, the program counter and the instruction on show. The picture is a slow-motion replay of the snapshot's last instructions
// (gpuplayer.ts), like the die view's, and it moves the way the die's does (die/diepulse.ts): an instruction is packets running along the die's own
// wires, in its colour, the wires stay lit behind it, the block it has reached glows, the program counter, the word fetched and the decoder show what
// they hold. Everything below the fans is drawn only when something changes.

// Zoom levels (board scale; the card is large, up to 3800 units, so they sit below the die's): the cover fades 0.16 -> 0.28, the traces and cells
// are there with it, the names come at 0.3, the second lines and the counters at 0.6.
const MEM_KINDS = new Set<GpuBlock['kind']>(['dram', 'banks', 'l1', 'l2', 'regfile']);
const [FADE_FROM, FADE_TO] = lodApi.DEVICE_LOD.gpu.fade,
  TEXT_Z = lodApi.DEVICE_LOD.gpu.text,
  DETAIL_Z = lodApi.DEVICE_LOD.gpu.detail;
/** Fan speed in turns per second: idle (just powered, cold), and at the card's throttle point. */
const FAN_IDLE = 0.5,
  FAN_FULL = 3.5;
/** Seen edge-on a turn is some blade spacings sliding past (the case fans do the same, a little slower). */
const BLADES_PER_TURN = 1.6;
/** Milliseconds one card cycle lasts in the replay, and how long an instruction takes to settle into a block's symbol. */
const CYCLE_MS = 1000 / CYCLES_PER_SEC,
  WIPE_MS = 320;

/** `live.ts` fan speed units per turn per second (an edge-on fan slides 0.8 blade lengths per unit; a card's turn is `BLADES_PER_TURN` of them). */
const TURNS_TO_SPEED = BLADES_PER_TURN / 0.8;

/** A card's fans may turn only while the machine runs and the card is fitted, not burnt and drawing power (a dead or unpowered card is still). */
export function cardSpins(live: boolean, d: { burnt: boolean; powerW: number } | undefined): boolean {
  return live && d !== undefined && !d.burnt && d.powerW > 0.05;
}

/** The point a fraction `f` of the way along a polyline (by length). */
export function along(pts: Pt[], f: number): Pt {
  let len = 0;
  for (let i = 1; i < pts.length; i++) {
    len += Math.abs(pts[i]![0] - pts[i - 1]![0]) + Math.abs(pts[i]![1] - pts[i - 1]![1]);
  }
  let d = Math.max(0, Math.min(1, f)) * len;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!,
      b = pts[i]!,
      seg = Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]);
    if (d <= seg || i === pts.length - 1) {
      const u = seg === 0 ? 0 : Math.min(1, d / seg);
      return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
    }
    d -= seg;
  }
  return pts[0]!;
}

/** How fast a card's fans turn (turns per second): the sim's fan speed (0 to 1, from the card's heat, zero-RPM when cool), a little faster under load. */
export function fanTurns(fan: number, busy: boolean): number {
  return fan <= 0 ? 0 : FAN_IDLE + (FAN_FULL - FAN_IDLE) * Math.min(1, fan) + (busy ? 0.6 : 0);
}

/** The colour of an instruction kind (the die's colours: ALU cyan, load amber, store green, branch pink). */
export function kindColor(T: Theme, kind: GpuStepKind): string {
  return kind === 'ld'
    ? T.ld
    : kind === 'st'
      ? T.st
      : kind === 'mask'
        ? T.mul
        : kind === 'br'
          ? T.br
          : kind === 'sys'
            ? T.mute
            : T.alu;
}

/** What a card is called while it does what, for the link block. */
export const PHASE_TEXT: Record<GpuSnap['phase'], string> = { idle: 'IDLE', in: 'LAUNCH', run: 'RUNNING', out: 'DONE' };

export interface GpuCardScene {
  slot: string;
  visual: string;
  origin: { x: number; y: number };
}

/** A packet in flight toward a block: the block glows while it arrives. */
interface Flight {
  to: string;
  t0: number;
  dur: number;
  color: string;
}

interface CardView {
  slot: string;
  plan: gpulayout.GpuPlan;
  root: pixi.Container;
  /** The die's insides: a still plate, the live layers over it, and the texts. */
  inner: pixi.Container;
  dyn: pixi.Graphics;
  /** Blocks glowing while an instruction is in them, the symbols the instruction lights, their texts, the wires lit behind a packet, the packets. */
  glowG: pixi.Graphics;
  litG: pixi.Graphics;
  texts: pixi.Container;
  trailG: pixi.Graphics;
  packetG: pixi.Graphics;
  cellTexts: Map<string, diepulse.CellTexts>;
  packets: diepulse.Packet[];
  trails: Map<string, diepulse.Trail>;
  flights: Flight[];
  glow: Map<string, { v: number; color: string }>;
  /** The instruction last sent along the wires on each SM (-1: the launch), and when each got into its block (wall ms). */
  sent: Map<number, string>;
  born: Map<string, number>;
  /** The shape of the animation last drawn, so a still card costs nothing. */
  animating: boolean;
  cover: pixi.Graphics;
  fans: { fan: EdgeFan; motor: FanMotor }[];
  wires: pixi.Container;
  cells: pixi.Container;
  names: pixi.Container;
  subs: pixi.Container;
  linkText: pixi.Text;
  ctrText: pixi.Text;
  memText: pixi.Text;
  player: gpuplayer.GpuPlayer;
  /** The memory parts of the die (card memory, banks, caches, registers) in card coordinates, with their cell grids. */
  memParts: GpuBlock[];
  /** The magnifier on card memory, like the RAM's. */
  lens: GpuLensView;
  tick: gpuplayer.GpuTick;
  snap: GpuSnap | undefined;
  /** The sim's fan speed of the card, 0 to 1. */
  fan: number;
  /** Whether the card may turn its fans: the machine runs and the card is fitted, not burnt and drawing power. */
  spin: boolean;
  sig: string;
}

/** A route's hops, as the board's live layer lights the card's copper from them (`board/three/accelbus.ts`). */
export type TrafficHops = readonly { link: { from: string; to: string }; reverse: boolean }[];

export class GpuView {
  readonly root = new pixi.Container();
  /** A route is sent (a launch crossing the host link, a load or store reaching card memory): the card's slot and the hops, for the copper lit on the PCB. */
  onTraffic?: (slot: string, hops: TrafficHops) => void;
  private T: Theme | null = null;
  private cards: CardView[] = [];
  private zoom = 1;
  /** The zoom the card being drawn is seen at (by its size and its distance from the centre): the view of its memory lens reads it. */
  private seen = 1;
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
    this.cards = scene.map((c) => this.build(T, c));
    this.root.visible = this.cards.length > 0;
  }

  private build(T: Theme, c: GpuCardScene): CardView {
    const plan = gpulayout.gpuPlan(c.visual),
      root = new pixi.Container(),
      inner = new pixi.Container(),
      plate = new pixi.Graphics(),
      dyn = new pixi.Graphics();
    root.position.set(c.origin.x, c.origin.y);
    // the die at the card's offset: its floor and blocks drawn once, then the traces, cells and names the zoom brings in, then the live layers over them
    const art = new pixi.Container();
    art.position.set(plan.origin.x, plan.origin.y);
    gpuFar(plate, T, plan.die);
    const near = gpuNear(T, plan.die);
    art.addChild(plate, near.wires, near.cells);
    const glowG = new pixi.Graphics(),
      litG = new pixi.Graphics(),
      texts = new pixi.Container(),
      trailG = new pixi.Graphics(),
      packetG = new pixi.Graphics();
    const live = new pixi.Container();
    live.addChild(glowG, dyn, litG, texts, trailG, packetG);
    inner.addChild(art, live);
    const names = new pixi.Container(),
      subs = new pixi.Container();
    names.position.set(plan.origin.x, plan.origin.y);
    subs.position.set(plan.origin.x, plan.origin.y);
    names.addChild(near.names);
    subs.addChild(near.subs);
    inner.addChild(names, subs);
    const low = (r: Rect, lines: number, size: number): number => r.y + r.h - 8 - lines * (size + 3);
    const linkText = label('PCIe', plan.link.x + 7, low(plan.link, 1, 12), 12, T.mute, {
      head: true,
      a: 0.95,
      minPx: 4,
    });
    const ctrText = label('', plan.mem.x + plan.mem.w - 7, plan.mem.y + 30, 8, T.mute, {
      a: 0.9,
      minPx: 4,
      anchor: [1, 0.5],
    });
    const memText = label('', plan.mem.x + plan.mem.w - 7, plan.mem.y + 12, 10, T.ink, {
      head: true,
      a: 0.95,
      anchor: [1, 0.5],
      minPx: 4,
    });
    inner.addChild(linkText, ctrText, memText);

    const cover = gpuCover(new pixi.Graphics(), T, plan);
    const fans = plan.fans.map((f) => ({ fan: new EdgeFan(f, T), motor: new FanMotor(fanBank.get(`gpu:${c.slot}`)) })); // the case fans' edge-on look, blades sliding along the module
    const lens = new GpuLensView();
    root.addChild(inner, cover, ...fans.map((f) => f.fan), lens.root);
    if (this.bare) {
      for (const n of [art, names, subs, cover, ...fans.map((f) => f.fan)]) {
        n.renderable = false;
      }
    }
    this.root.addChild(root);
    return {
      slot: c.slot,
      plan,
      root,
      inner,
      dyn,
      glowG,
      litG,
      texts,
      trailG,
      packetG,
      cellTexts: new Map(),
      packets: [],
      trails: new Map(),
      flights: [],
      glow: new Map(),
      sent: new Map(),
      born: new Map(),
      animating: false,
      cover,
      fans,
      wires: near.wires,
      cells: near.cells,
      names,
      subs,
      linkText,
      ctrText,
      memText,
      player: new gpuplayer.GpuPlayer(),
      lens,
      memParts: plan.die.blocks
        .filter((b) => MEM_KINDS.has(b.kind))
        .map((b) => ({
          ...b,
          rect: { x: b.rect.x + plan.origin.x, y: b.rect.y + plan.origin.y, w: b.rect.w, h: b.rect.h },
        })),
      tick: { step: null, index: -1, length: 0, progress: 0, round: 0, playing: false, cycle: 0, sms: [], warps: [] },
      snap: undefined,
      fan: 0,
      spin: false,
      sig: '',
    };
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
    return cardCandidates('gpu', this.cards, this.rects, view, this.zoom, DETAIL_Z);
  }

  /** Per frame. `inner` is false while the case's exterior covers the board (nothing to draw). `lod`: the view, and who may show counters; a card out of view is not drawn (its fans stop with it). */
  frame(dt: number, inner: boolean, paused = false, lod?: lodApi.CardLod): void {
    this.root.visible = inner && this.cards.length > 0;
    if (!this.root.visible || !this.T) {
      return;
    }
    // a paused game has no game time, but a card that is stepped still has to move: its packets and lights run on the wall clock then
    const wall = performance.now(),
      wdt = Math.min(0.1, Math.max(0, (wall - this.lastWall) / 1000));
    this.lastWall = wall;
    this.now += (paused ? wdt : dt) * 1000;
    const { T } = this;
    for (const c of this.cards) {
      const pl = this.rects.place(c, c.root, lod?.view),
        on = pl.onScreen,
        z = lodApi.seenZoom(this.zoom, pl.focus),
        fade = lodApi.smooth(FADE_FROM, FADE_TO, z);
      this.seen = z;
      c.root.visible = on;
      // the fans: on whatever the zoom, while the card is in view
      // (the motors run for every card, in view or not, so the speed other views read (the airflow lens) is always the card's real one)
      const target = c.snap && c.spin ? fanTurns(c.fan, c.snap.phase !== 'idle') * TURNS_TO_SPEED : 0;
      let speed = 0;
      for (const f of c.fans) {
        speed = f.motor.step(dt, target);
        if (on) {
          f.fan.spin(speed * dt * 0.8, Math.min(1, speed / (FAN_FULL * TURNS_TO_SPEED)));
        }
      }
      fanBank.set(`gpu:${c.slot}`, speed);
      // a paused game can be scrubbed: the Trace panel names a cycle of this card's last instructions and the card shows the machine at it
      const mine = scrubTarget.peek() === `gpu:${c.slot}`,
        cur = mine ? scrubCursor.peek() : null;
      if (cur !== null) {
        c.tick = c.player.seek(0, cur);
      } else {
        if (c.player.scrubbed) {
          c.player.resume();
        }
        c.tick = c.player.advance(dt, paused);
      }
      if (mine) {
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
      c.cover.alpha = 1 - fade;
      c.inner.alpha = fade;
      c.inner.visible = fade > 0.02;
      if (!c.inner.visible || !on) {
        c.lens.hide();
        continue;
      }
      // names and counters fade in over a short band (no pop); a redraw is only asked for when one starts to show
      const { ta, da, showText, showDetail } = cardText(z, lod, `gpu:${c.slot}`, TEXT_Z, DETAIL_Z);
      c.names.visible = c.linkText.visible = c.texts.visible = showText;
      c.names.alpha = c.linkText.alpha = c.texts.alpha = ta;
      c.subs.visible = c.ctrText.visible = c.memText.visible = showDetail;
      c.subs.alpha = c.ctrText.alpha = c.memText.alpha = da;
      this.animate(T, c, cur !== null);
      const t = c.tick,
        s = c.snap;
      const sig = `${t.index}|${t.round}|${Math.round(t.progress * 6)}|${t.step?.mask ?? -1}|${s?.phase ?? '-'}|${s?.stack.length ?? 0}|${s ? s.stats.cycles : -1}|${s?.launches ?? 0}|${showText ? 1 : 0}${showDetail ? 1 : 0}`;
      if (sig === c.sig) {
        continue;
      }
      c.sig = sig;
      this.draw(T, c);
    }
  }

  /** A hop of a route as a link in card coordinates, for the packets. */
  private hopLink(c: CardView, h: gpuroute.Hop) {
    const o = c.plan.origin;
    return { id: h.link.id, lanes: h.link.lanes, pts: h.link.pts.map((p): Pt => [p[0] + o.x, p[1] + o.y]) };
  }

  /** Send an instruction along its route: a packet on each wire in turn, in its colour. One card cycle a wire on the engines that pipeline, the instruction's own length shared out on the unit. */
  private fly(c: CardView, route: gpuroute.Hop[], color: string, cost: number, back = false): void {
    const n = route.length;
    if (n === 0) {
      return;
    }
    // (a load brings its word from the card memory: the way back along the route)
    this.onTraffic?.(c.slot, back ? route.map((h) => ({ link: h.link, reverse: !h.reverse })) : route);
    const pipelined = c.plan.die.input.kind !== 'simd',
      sp = pipelined ? CYCLE_MS * 0.9 : Math.max(CYCLE_MS * 0.9, (Math.max(1, cost) * CYCLE_MS) / n),
      dur = Math.max(sp * 1.1, 180);
    route.forEach((h, i) => {
      const link = this.hopLink(c, h),
        t0 = this.now + i * sp,
        { packet, trail } = diepulse.packetOn(link, { reverse: h.reverse, t0, dur, color });
      c.packets.push(packet);
      c.trails.set(link.id, trail);
      c.flights.push({ to: h.reverse ? h.link.from : h.link.to, t0, dur, color });
    });
  }

  /** The moving parts: packets on the wires, the glow of the blocks they reach, what the symbols of the front end hold. */
  private animate(T: Theme, c: CardView, frozen: boolean): void {
    const { now } = this,
      { tick: t, snap: s, plan } = c;
    if (!s) {
      c.sent.clear();
      c.packets = [];
      c.trails.clear();
      c.flights = [];
    } else if (frozen) {
      // held on a cycle: nothing travels, the path the instruction on show took stays lit
      c.packets = [];
      c.flights = [];
      c.sent.clear();
      for (const sm of t.sms) {
        if (!sm.step) {
          continue;
        }
        for (const h of gpuroute.gpuRoute(plan.die, sm.step, sm.sm)) {
          const link = this.hopLink(c, h);
          const color = kindColor(T, sm.step.kind);
          const { trail } = diepulse.packetOn(link, { reverse: h.reverse, t0: now, dur: 1, color });
          c.trails.set(link.id, { ...trail, t0: now - 250 });
        }
      }
    } else {
      if (s.phase === 'in' && c.sent.get(-1) !== `in:${s.launches}`) {
        c.sent.set(-1, `in:${s.launches}`);
        this.fly(c, gpuroute.launchRoute(plan.die), T.br, 4);
      }
      for (const sm of t.sms) {
        const key = `${s.launches}:${sm.index}`;
        if (c.sent.get(sm.sm) === key) {
          continue;
        }
        c.sent.set(sm.sm, key);
        if (sm.step) {
          this.fly(
            c,
            gpuroute.gpuRoute(plan.die, sm.step, sm.sm),
            kindColor(T, sm.step.kind),
            sm.step.cost,
            sm.step.kind === 'ld',
          );
        }
      }
    }
    c.flights = c.flights.filter((f) => f.t0 + f.dur > now);

    // blocks glow while a packet is arriving in them
    const want = new Map<string, string>();
    for (const f of c.flights) {
      if (now >= f.t0) {
        want.set(f.to, f.color);
      }
    }
    for (const [id, color] of want) {
      c.glow.set(id, { v: Math.min(1, (c.glow.get(id)?.v ?? 0) + 0.25), color });
    }
    for (const [id, g] of c.glow) {
      if (!want.has(id)) {
        g.v *= 0.9;
        if (g.v < 0.02) {
          c.glow.delete(id);
        }
      }
    }
    const byId = new Map(plan.blocks.map((b) => [b.id, b]));

    // the symbols of the front end: the program counter's digits, the word fetched, the decoded word and the control lines it raises
    const wall = performance.now(),
      used = new Set<string>(),
      born = new Map<string, number>();
    const lit: { rect: Rect; color: string; a: number }[] = [];
    for (const b of plan.blocks) {
      if (b.kind !== 'pc' && b.kind !== 'fetch' && b.kind !== 'decode') {
        continue;
      }
      const a = gpuGlyphArea({ kind: b.kind, rect: b.rect });
      const sm = t.sms.find((x) => x.sm === (b.sm ?? 0));
      if (!a || !sm?.step || !s) {
        continue;
      }
      const k = `${b.id}:${s.launches}:${sm.index}`;
      born.set(k, c.born.get(k) ?? wall);
      const u = Math.min(1, (wall - born.get(k)!) / WIPE_MS),
        prog = u * u * (3 - 2 * u);
      const live = gpuGlyphLive(
        { id: b.id, kind: b.kind, label: b.kind === 'fetch' ? 'FETCH' : b.kind.toUpperCase(), rect: b.rect },
        a,
        { step: sm.step, prog },
      );
      for (const l of live.lit) {
        lit.push({ rect: l.rect, color: T[l.color], a: l.a });
      }
      let ct = c.cellTexts.get(b.id);
      if (!ct) {
        ct = new diepulse.CellTexts(c.texts);
        c.cellTexts.set(b.id, ct);
      }
      used.add(b.id);
      live.texts.forEach((x, n) => ct!.set(n, { top: x.top, bottom: x.bottom, rect: x.rect, color: T.on }));
      ct.hideFrom(live.texts.length);
    }
    // the host side: the link and the launch registers move while a launch crosses the link and the kernel runs
    for (const b of plan.blocks) {
      if (b.kind !== 'pcie' && b.kind !== 'launch') {
        continue;
      }
      const a = gpuGlyphArea({ kind: b.kind, rect: b.rect });
      if (!a || !s) {
        continue;
      }
      const live = gpuHostLive(b.kind, a, { phase: s.phase, lanes: s.lanes, launches: s.launches, ms: now });
      for (const l of live.lit) {
        lit.push({ rect: l.rect, color: T[l.color], a: l.a });
      }
      let ct = c.cellTexts.get(b.id);
      if (!ct) {
        ct = new diepulse.CellTexts(c.texts);
        c.cellTexts.set(b.id, ct);
      }
      used.add(b.id);
      live.texts.forEach((x, n) => ct!.set(n, { top: x.top, bottom: x.bottom, rect: x.rect, color: T.on }));
      ct.hideFrom(live.texts.length);
    }
    // the memory parts: what the instruction moves through them, in them
    if (!s) {
      c.lens.hide();
    }
    if (s) {
      const sms = t.sms.length > 0 ? t.sms : [];
      const memStepOf = (sm: number | null): GpuStep | null =>
        [...s.trace].reverse().find((x) => x.mem && (sm === null || (x.sm ?? 0) === sm)) ?? null;
      for (const b of c.memParts) {
        const a = gpuGlyphArea({ kind: b.kind, rect: b.rect });
        if (!a) {
          continue;
        }
        const own = b.sm !== undefined && plan.die.input.sms > 1 ? b.sm : null,
          shared = b.kind === 'dram' || b.kind === 'l2';
        const sm = shared ? (sms.find((x) => x.step?.mem)?.sm ?? sms[0]?.sm ?? 0) : (own ?? 0),
          tk = sms.find((x) => x.sm === sm);
        const step = tk?.step ?? null;
        const live = gpuMemLive(b, a, {
          step,
          memStep: step?.mem ? step : memStepOf(shared ? null : sm),
          sm,
          perSm: plan.perSm,
          banks: plan.die.input.banks,
          lineWords: plan.die.input.lineWords,
          cache:
            b.kind === 'l1'
              ? s.caches?.find((x) => x.level === 'L1' && (x.sm ?? 0) === sm)
              : b.kind === 'l2'
                ? s.caches?.find((x) => x.level === 'L2')
                : undefined,
          round: tk?.round ?? 0,
        });
        if (b.kind === 'dram') {
          // the one magnifier: the words around the address the last load or store touched, beside its cell
          const ms = step?.mem ? step : memStepOf(null),
            lens = gpuLensRows(ms);
          if (lens && ms && b.bytes) {
            c.lens.set(
              T,
              lens,
              dramCellRect(a, b.bytes, lens.addr),
              b.rect,
              this.seen,
              kindColor(T, ms.kind),
              ms === step,
            );
          } else {
            c.lens.hide();
          }
        }
        for (const l of live.lit) {
          lit.push({ rect: l.rect, color: T[l.color], a: l.a });
        }
        let ct = c.cellTexts.get(b.id);
        if (!ct) {
          ct = new diepulse.CellTexts(c.texts);
          c.cellTexts.set(b.id, ct);
        }
        used.add(b.id);
        live.texts.forEach((x, n) => {
          const color = x.ink ? T.ink : T.on;
          if (x.small) {
            ct!.line(n, { text: x.top, rect: x.rect, color, fit: x.fit });
          } else {
            ct!.set(n, { top: x.top, bottom: x.bottom, rect: x.rect, color });
          }
        });
        ct.hideFrom(live.texts.length);
      }
    }
    c.born = born;
    for (const [id, ct] of c.cellTexts) {
      if (!used.has(id)) {
        ct.hideFrom(0);
      }
    }

    const busy = c.packets.length > 0 || c.glow.size > 0 || c.trails.size > 0 || lit.length > 0 || c.animating;
    if (!busy) {
      return;
    }
    c.animating = c.packets.length > 0 || c.glow.size > 0 || c.trails.size > 0;
    const gg = c.glowG;
    gg.clear();
    for (const [id, g] of c.glow) {
      const b = byId.get(id);
      if (b) {
        box(gg, b.rect.x, b.rect.y, b.rect.w, b.rect.h, 3, {
          fill: g.color,
          fa: 0.16 * g.v,
          stroke: g.color,
          lw: 2.5,
          sa: 0.55 * g.v,
        });
      }
    }
    c.litG.clear();
    for (const l of lit) {
      box(c.litG, l.rect.x, l.rect.y, l.rect.w, l.rect.h, 1.5, { fill: l.color, fa: l.a });
    }
    diepulse.drawTrails(c.trailG, c.trails, { now, zoom: 1 });
    c.packets = diepulse.drawPackets(c.packetG, c.packets, { now, zoom: 1, ink: T.ink });
  }

  private draw(T: Theme, c: CardView): void {
    const g = c.dyn,
      p = c.plan,
      t = c.tick,
      s = c.snap,
      { step } = t;
    g.clear();
    const col = step ? kindColor(T, step.kind) : T.alu,
      pulse = 1 - t.progress * 0.6;
    const on = (s !== undefined && s.phase !== 'idle') || t.playing;
    // lanes: lit under the mask, dark when the mask turned them off
    const smTick = (sm: number) => t.sms.find((x) => x.sm === sm),
      smStep = (sm: number) => smTick(sm)?.step ?? step;
    const laneOn = (k: number): boolean => {
      const st = smStep(Math.floor(k / p.perSm));
      return st ? ((st.mask >>> (k % p.perSm)) & 1) === 1 : true;
    };
    p.laneCells.forEach((r, k) => {
      const act = laneOn(k),
        units = laneUnits(r);
      if (!s) {
        g.rect(r.x, r.y, r.w, r.h).fill({ color: T.line, alpha: 0.18 });
      } else if (act) {
        // a roomy cell keeps its ALU readable: a faint wash, and the unit the instruction goes through lit
        g.rect(r.x, r.y, r.w, r.h)
          .fill({ color: col, alpha: units ? (on ? 0.08 + 0.12 * pulse : 0.06) : on ? 0.28 + 0.55 * pulse : 0.2 })
          .stroke({ width: 2, color: col, alpha: on ? 0.8 : 0.35 });
        const st = smStep(Math.floor(k / p.perSm)),
          u = units && st ? aluUnitOf(st.name) : -1;
        if (units && u >= 0) {
          const ur = units.units[u]!;
          g.rect(ur.x, ur.y, ur.w, ur.h).fill({ color: col, alpha: on ? 0.55 + 0.35 * pulse : 0.35 });
          g.rect(units.res.x, units.res.y, units.res.w, units.res.h).fill({
            color: col,
            alpha: on ? 0.4 * pulse + 0.15 : 0.15,
          });
        }
      } else {
        g.rect(r.x, r.y, r.w, r.h)
          .fill({ color: '#000000', alpha: 0.55 })
          .stroke({ width: 1.5, color: T.line, alpha: 0.5 });
      }
    });
    // the execution mask, one bit per lane
    p.maskBits.forEach((r, k) => {
      const act = laneOn(k);
      g.rect(r.x, r.y, r.w, r.h).fill({ color: act && s ? T.alu : '#000000', alpha: act && s ? 0.75 : 0.45 });
    });
    // the mask stack: slots filled to the card's current depth
    const depth = s?.stack.length ?? 0;
    p.maskSlots.forEach((r, k) => {
      if (k < depth) {
        g.rect(r.x, r.y, r.w, r.h).fill({ color: T.mul, alpha: 0.85 });
      }
    });
    // the registers: a cell is bright when the lane holds something, the destination of the instruction on show glows in its colour
    for (const set of p.regSets) {
      set.rows.forEach((row, ri) => {
        const cw = row.w / set.cols,
          vals = s?.regs[ri];
        for (let l = 0; l < set.cols; l++) {
          g.rect(row.x + l * cw + 0.5, row.y, Math.max(1, cw - 1), row.h).fill({
            color: T.alu,
            alpha: vals && vals[set.lane0 + l] !== 0 ? 0.5 : 0.1,
          });
        }
        if (step && step.dest === ri) {
          g.rect(row.x, row.y, row.w, row.h)
            .fill({ color: col, alpha: 0.55 * pulse })
            .stroke({ width: 1.5, color: col, alpha: 0.9 });
        }
      });
    }
    // the banks: the addresses queued on each, served one round at a time
    const t0: gpuplayer.GpuTick = { ...t, step: smStep(0), round: smTick(0)?.round ?? t.round };
    const mem = t0.step?.kind === 'ld' || t0.step?.kind === 'st';
    const bad = gpuplayer.conflicted(t0);
    p.bankBars.forEach((r, b) => {
      const { queued, served } = gpuplayer.bankState(t0, b),
        along = r.w >= r.h,
        len = (along ? r.w : r.h) - 4,
        segL = len / 8;
      for (let k = 0; k < Math.min(queued, 8); k++) {
        const f = { color: k < served ? col : T.line, alpha: k < served ? 0.9 : 0.5 };
        if (along) {
          g.rect(r.x + 2 + k * segL + 1, r.y + 1, segL - 2, r.h - 2).fill(f);
        } else {
          g.rect(r.x + 1, r.y + r.h - 2 - (k + 1) * segL + 1, r.w - 2, segL - 2).fill(f);
        }
      }
      if (queued > 1) {
        g.rect(r.x - 2, r.y - 2, r.w + 4, r.h + 4).stroke({ width: 3, color: T.bad, alpha: 0.9 });
      }
    });
    if (mem) {
      g.rect(p.mem.x, p.mem.y, p.mem.w, p.mem.h).fill({ color: bad ? T.bad : col, alpha: 0.12 * pulse });
    } // the card memory answers
    // the warps: a chip each, lit by the instruction it holds (its mask as a bar) and outlined while it is the one issuing
    for (const w of p.warpCells) {
      const wt = t.warps.find((x) => x.sm === w.sm && x.warp === w.warp),
        r = w.rect;
      if (!wt) {
        g.rect(r.x, r.y, r.w, r.h).fill({ color: '#000000', alpha: 0.3 });
        continue;
      }
      let n = 0;
      for (let k = 0; k < p.perSm; k++) {
        if ((wt.mask >>> k) & 1) {
          n++;
        }
      }
      g.rect(r.x + 2, r.y + r.h - 6, (r.w - 4) * (n / p.perSm), 4).fill({ color: T.alu, alpha: 0.85 });
      if (wt.busy) {
        g.rect(r.x, r.y, r.w, r.h).stroke({ width: 2, color: wt.index === t.index ? col : T.mul, alpha: 0.9 });
      }
    }
    // card memory: the map of cells, each as full as the words in it
    const dram = c.memParts.find((b) => b.kind === 'dram'),
      da = dram && gpuGlyphArea({ kind: 'dram', rect: dram.rect });
    if (dram && da && s?.fill) {
      for (const f of dramFill(da, dram.bytes ?? 0, s.fill)) {
        g.rect(f.rect.x, f.rect.y, f.rect.w, f.rect.h).fill({ color: T[f.color], alpha: f.a });
      }
    }
    // the PCIe link: lit while a launch crosses it
    const hop = s?.phase === 'in' || s?.phase === 'out';
    if (hop) {
      g.rect(p.link.x, p.link.y, p.link.w, p.link.h).fill({ color: T.mul, alpha: 0.18 });
    }
    // the texts
    c.linkText.text = s ? `PCIe ${PHASE_TEXT[s.phase]}` : 'PCIe';
    const ms = smStep(0),
      accesses = ms?.banks ? ms.banks.reduce((n, v) => n + v, 0) : 0;
    c.memText.text =
      s && mem && ms
        ? `${ms.name} · ${accesses} access${accesses === 1 ? '' : 'es'}${bad ? ` · ${ms.cost} cycles` : ''}`
        : '';
    c.ctrText.text = s
      ? `${s.launches} launches · ${s.stats.instructions} instr · ${s.stats.idleLaneSlots} idle · ${s.stats.conflictCycles} conflicts`
      : '';
    void gpuplayer.stepText;
  }
}
