// What a frame's crossed cycles do to the die (see dieview.ts): the writes the engine logged mark what changed, and the beats of the
// instructions send their data along the wires and tell the board.

import { Ev } from '../../sim/engines/events';
import type { CpuPlan } from '../core/cpuplan';
import { opClass, packetsFor, regsRead } from './diemotion';
import * as dietraffic from './dietraffic';
import type { StoreEvent } from './motionstore';
import type { BeatEvent } from './motiontypes';
import type { Marks } from './viewmarks';
import { CYCLE_MS } from './viewvalues';
import type { SendAt, WireTraffic } from './viewwires';
import { IRQ } from '@/core/sim/memmap';

/** The cache of each `Which` code of a hit or fill. */
const WHICH = ['d', 'i', 'l2'];

/** Who outside the die is told what happens on it. */
interface BeatHooks {
  onMemory: ((e: dietraffic.MemoryTouch) => void) | null;
  onInterrupt: ((line: number) => void) | null;
}

/** Where the beats of a frame land. `plan` is the plan the replay moves on. */
export interface BeatSink extends Pick<SendAt, 'T' | 'now'> {
  plan: CpuPlan;
  marks: Marks;
  wires: WireTraffic;
  hooks: BeatHooks;
}

type StoreHandler = (e: StoreEvent, sink: BeatSink) => void;

function cacheTouched(e: StoreEvent, { marks, now }: BeatSink): void {
  marks.slot.set(String(WHICH[e.a]) + e.b, now);
}

function tlbTouched(e: StoreEvent, { marks, now }: BeatSink): void {
  if (e.a === 2) {
    marks.sys.set('fault', now);
    return;
  }
  marks.slot.set(`t${e.b}`, now);
  marks.tlbKind.set(e.b, e.a);
}

function interrupted(e: StoreEvent, sink: BeatSink): void {
  const { plan, marks, wires, T, now } = sink;
  marks.sys.set('irq', now);
  const wire = plan.links.find((l) => l.kind === 'irq');
  // where the line came from: the timer (on the die) along its tick wire, any other (disk, network, USB) in over the system bus
  const from = plan.links.find((l) => l.id === (e.a === IRQ.TIMER ? 'timer-intc' : 'fab-intc'));
  if (e.a === IRQ.TIMER) {
    marks.sys.set('mm:timer', now);
  }
  const at: SendAt = { T, now, cls: 'br' };
  if (from) {
    wires.send([{ link: from, reverse: false, delay: 0, color: 'inst' }], at);
  }
  // the interrupt comes in along its wire from the controller
  if (wire) {
    wires.send([{ link: wire, reverse: false, delay: from ? 1 : 0, color: 'inst' }], at);
  }
  sink.hooks.onInterrupt?.(e.a);
}

/** What each kind of logged write does. */
const STORED = new Map<number, StoreHandler>([
  [
    Ev.Reg,
    (e, { marks, now }) => {
      marks.regWrite[e.a] = now;
    },
  ],
  [Ev.Hit, cacheTouched],
  [Ev.Fill, cacheTouched],
  [
    Ev.Pred,
    (e, { marks, now }) => {
      marks.slot.set(`p${e.a}`, now);
    },
  ],
  [Ev.Tlb, tlbTouched],
  [Ev.Irq, interrupted],
  [
    Ev.Iret,
    (_e, { marks, now }) => {
      marks.sys.set('iret', now);
    },
  ],
  [
    Ev.Space,
    (_e, { marks, now }) => {
      marks.sys.set('space', now);
    },
  ],
  [
    Ev.Mem,
    (e, { hooks, now }) => {
      hooks.onMemory?.(dietraffic.accessTouch(e, now)); // (a load or a store, when the engine logs it)
    },
  ],
]);

/** Reads of the register file, a miss, a result, a flush. */
function markBeat(ev: BeatEvent, { marks, now }: BeatSink): void {
  if (ev.to === 'D') {
    for (const r of regsRead(ev.text)) {
      marks.regRead[r] = now + CYCLE_MS * 0.1;
    }
  }
  if (ev.to === 'M' && ev.miss) {
    marks.flash.miss = now;
  }
  if (ev.to === 'R') {
    marks.flash.result = now;
  }
  if (ev.to === 'x') {
    marks.flash.flush = now;
  }
}

/** One instruction's beat. `events` are the writes of the beat's cycle. */
function playBeat(ev: BeatEvent, events: StoreEvent[], sink: BeatSink): void {
  const { plan, wires, T, now } = sink;
  const cls = opClass(ev.op);
  wires.send(packetsFor(plan, ev, { events }), { T, now, cls });
  markBeat(ev, sink);
  if (ev.to === 'F') {
    sink.hooks.onMemory?.(dietraffic.fetchTouch(ev.pc, cls, now));
  }
}

/** The clock beats once per cycle. */
function tickClock({ plan, marks, wires, T, now }: BeatSink): void {
  marks.flash.clock = now;
  const link = plan.links.find((x) => x.id === 'clk-core');
  if (link) {
    wires.send([{ link, reverse: false, delay: 0, color: 'mute' }], { T, now, cls: 'sys' });
  }
}

function byCycleOf(events: StoreEvent[]): Map<number, StoreEvent[]> {
  const out = new Map<number, StoreEvent[]>();
  for (const e of events) {
    const l = out.get(e.cycle);
    if (l) {
      l.push(e);
    } else {
      out.set(e.cycle, [e]);
    }
  }
  return out;
}

/** The writes and beats a frame crossed. */
export function playBeats(
  sink: BeatSink,
  { applied, beats, tick }: { applied: StoreEvent[]; beats: BeatEvent[]; tick: boolean },
): void {
  const byCycle = byCycleOf(applied);
  for (const e of applied) {
    STORED.get(e.kind)?.(e, sink);
  }
  for (const ev of beats) {
    playBeat(ev, byCycle.get(ev.cycle) ?? [], sink);
  }
  if (tick) {
    tickClock(sink);
  }
}
