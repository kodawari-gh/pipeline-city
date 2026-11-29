import { NPU_MEM, NpuOp } from '@/core/sim/memmap';
import type { Theme } from '@/core/render/theme';
import { must } from '../../cpu/sim/must';
import * as diepulse from '../../cpu/render/die/diepulse';
import * as npuglyph from './npuglyph';
import { REPLAY_HOP_MS, replayStepMs } from './npuplayer';
import * as npuroute from './npuroute';
import type { CardTouch, CardView } from './npucard';

// What travels along the wires of an AI card's die: the packets of a launch's steps, and the CPU's own accesses through the window.

/** A route's hops, as the board's live layer lights the card's copper from them (`board/three/accelbus.ts`). */
export type TrafficHops = readonly { link: { from: string; to: string }; reverse: boolean }[];

/** How long a hop of a live launch's packet takes (ms): the card's own phases are far shorter than a frame. */
const LIVE_HOP_MS = 420;
/** How long a CPU access stays lit in the die (ms), the least gap between two packets of the same kind, and the longest stretch of card memory shown as one access (bytes). */
const TOUCH_MS = 900,
  HOST_GAP_MS = 140,
  TOUCH_SPAN = 256;

/** A packet on one hop's wire, with the trail it leaves. */
function addPacket(c: CardView, h: npuroute.NpuHop, run: { t0: number; dur: number; color: string }): void {
  const o = { id: h.link.id, lanes: h.link.lanes, pts: h.link.pts };
  const { packet, trail } = diepulse.packetOn(o, { reverse: h.reverse, ...run });
  c.packets.push(packet);
  c.trails.set(h.link.id, trail);
}

/** The time a descriptor's packets take along their route (ms). */
function hopTime(show: npuglyph.NpuShow): number {
  if (!show.replay) {
    return LIVE_HOP_MS;
  }
  return show.phase === 'run' ? replayStepMs(must(show.step, 'replay step')) : REPLAY_HOP_MS;
}

/** The colour of a descriptor's packets: loads amber, products purple, the bias cyan, the relu pink, stores green. */
function stepColor(T: Theme, op: number): string {
  const colors: Partial<Record<number, string>> = {
    [NpuOp.Load]: T.ld,
    [NpuOp.Bias]: T.alu,
    [NpuOp.Relu]: T.br,
    [NpuOp.Store]: T.st,
  };
  return colors[op] ?? T.mul;
}

/** The colour of the packets of a launch in the phase it is in. */
function phaseColor(T: Theme, phase: npuglyph.NpuShow['phase'], op: number): string {
  if (phase === 'in') {
    return T.alu;
  }
  return phase === 'out' ? T.st : stepColor(T, op);
}

/** The route of the step the launch has reached, told once per launch, phase and descriptor; null when there is nothing new to send. */
export function newRoute(c: CardView, show: npuglyph.NpuShow): npuroute.NpuHop[] | null {
  const { phase } = show;
  if (phase === 'idle') {
    c.sent = '';
    return null;
  }
  const key = `${c.player.token}:${phase}:${show.index}`;
  if (c.sent === key) {
    return null;
  }
  c.sent = key;
  if (phase === 'run' && !show.step) {
    return null;
  }
  const route = npuroute.npuRoute(c.geo.plan, show.step?.op ?? 0, phase);
  return route.length === 0 ? null : route;
}

/** Send a step along its route: a packet on each wire in turn, in its colour. */
export function sendRoute(
  c: CardView,
  route: readonly npuroute.NpuHop[],
  { T, show, now }: { T: Theme; show: npuglyph.NpuShow; now: number },
): void {
  const color = phaseColor(T, show.phase, show.step?.op ?? 0);
  const total = hopTime(show),
    sp = (total * 0.9) / route.length,
    dur = Math.max(sp * 1.1, 200);
  for (const [i, h] of route.entries()) {
    addPacket(c, h, { t0: now + i * sp, dur, color });
  }
}

interface Access {
  store: boolean;
  /** The offset in the card's window (bytes). */
  off: number;
  now: number;
}

/** The stretch of card memory the CPU is on: accesses in a row of one kind, close together, are one stretch (a copy loop); only the newest part of it stays lit. */
function memTouch(t: CardTouch | null, { store, off, now }: Access): CardTouch {
  const lo = (off - NPU_MEM) & ~3,
    hi = lo + 4;
  if (t && t.reg < 0 && t.store === store && now - t.at < 400 && lo <= t.hi + 64 && hi >= t.lo - 64) {
    const top = Math.max(t.hi, hi);
    return { store, reg: -1, lo: Math.max(Math.min(t.lo, lo), top - TOUCH_SPAN), hi: top, at: now };
  }
  return { store, reg: -1, lo, hi, at: now };
}

/** Light the place of a CPU access in the die (an idle card redraws), and give the wire it takes inside the card. */
export function noteTouch(c: CardView, a: Access): { access: npuroute.HostAccess; route: npuroute.NpuHop[] } {
  const { store, off, now } = a,
    mem = off >= NPU_MEM;
  c.touch = mem ? memTouch(c.touch, a) : { store, reg: npuglyph.ctlRowOf(off), lo: 0, hi: 0, at: now };
  c.sig = '';
  const access: npuroute.HostAccess = `${mem ? 'mem' : 'reg'}-${store ? 'write' : 'read'}`;
  return { access, route: npuroute.npuHostRoute(c.geo.plan, access) };
}

/** Send the CPU's access along its wire. Nothing is sent while the die is not drawn, or packets would pile up unseen. */
export function sendHost(
  c: CardView,
  { access, route }: ReturnType<typeof noteTouch>,
  { color, now }: { color: string; now: number },
): void {
  if (!c.die.visible || c.packets.length > 40 || now - (c.sentAt.get(access) ?? -1e9) < HOST_GAP_MS) {
    return;
  }
  c.sentAt.set(access, now);
  for (const h of route) {
    addPacket(c, h, { t0: now, dur: 260, color });
  }
}

/** What card `c` shows at `now`: its player's frame, with the CPU's last touch on top while it fades (a touch that faded out is dropped). */
export function showOf(c: CardView, now: number): npuglyph.NpuShow | null {
  const base = c.player.show(now),
    fresh = c.touch ? 1 - (now - c.touch.at) / TOUCH_MS : 0;
  if (c.touch && fresh <= 0) {
    c.touch = null;
  }
  return base && c.touch
    ? { ...base, touch: { store: c.touch.store, reg: c.touch.reg, lo: c.touch.lo, hi: c.touch.hi, fresh } }
    : base;
}
