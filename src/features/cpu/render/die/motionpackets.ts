// The data that moves with the instructions (see diemotion.ts): the packets a beat sends along the die's wires.

import { Ev, Which } from '../../sim/engines/events';
import type { CpuPlan } from '../core/cpuplan';
import { execUnit, opClass } from './motionhosts';
import { linkBetween } from './motionroute';
import type { BeatContext, BeatEvent, PacketPlan } from './motiontypes';
import { nth } from '@/features/board/render/wiring/lane';

interface ChainStyle {
  color?: PacketPlan['color'];
  /** Cycles between one hop and the next. */
  step?: number;
  /** The link kinds the chain may take; all of them by default. */
  kinds?: readonly string[];
}

const FLUSH: ChainStyle = { color: 'bad', kinds: ['flush'] };
const NO_EVENTS: BeatContext = { events: [] };

/** The packets of one beat, as they are put on the die's wires. */
class Wires {
  readonly out: PacketPlan[] = [];
  readonly ooo: boolean;
  /** The block between the core and the system bus: the L2 when the die has one. */
  readonly outer: 'l2' | 'fabric';
  constructor(
    readonly plan: CpuPlan,
    private readonly ctx: BeatContext,
  ) {
    this.ooo = plan.arch === 'ooo';
    this.outer = this.has('l2') ? 'l2' : 'fabric';
  }

  has(id: string): boolean {
    return this.plan.blocks.some((b) => b.id === id);
  }

  /** The beat's cycle saw a store event of this kind on this cache. */
  saw(kind: number, which: number): boolean {
    return this.ctx.events.some((e) => e.kind === kind && e.a === which);
  }

  /** Packets along a chain of blocks, each hop `step` cycles after the last; blocks the die lacks are skipped. */
  chain(ids: string[], delay: number, { color = 'inst', step = 0.3, kinds }: ChainStyle = {}): void {
    const list = ids.filter((id) => this.has(id)).filter((x, i, all) => i === 0 || x !== all[i - 1]);
    for (let i = 1; i < list.length; i++) {
      const l = linkBetween(this.plan, { from: nth(list, i - 1), to: nth(list, i) }, kinds);
      if (l) {
        this.out.push({ ...l, delay: delay + (i - 1) * step, color });
      }
    }
  }

  /** A load: the address goes to the data cache; on a hit the word comes straight back, on a miss the line comes from RAM through the bus (and the L2). */
  load(delay: number, miss: boolean, wait = 0): void {
    this.chain(['lsu', 'dc'], delay);
    if (!miss) {
      this.chain(['dc', 'lsu'], delay + 0.5);
      return;
    }
    this.chain(['dc', this.outer, 'fabric', 'mc'], delay + 0.3, { color: 'mute', step: 0.25 });
    this.chain(['mc', 'fabric', this.outer, 'dc', 'lsu'], delay + 1 + wait * 0.6);
  }
}

function fetchPackets(w: Wires): void {
  w.chain(['pc', 'fetch'], 0);
  if (!w.has('ic')) {
    // no instruction cache: fetches go to the system bus, through the shared L2 when the fetch unit is wired to it (a multicore tile)
    const wired = w.outer === 'l2' && linkBetween(w.plan, { from: 'fetch', to: 'l2' }) !== null;
    const via = wired ? 'l2' : 'fabric';
    w.chain(['fetch', via, 'fabric', 'mc'], 0.1, { color: 'mute', step: 0.2 });
    w.chain(['mc', 'fabric', via, 'fetch'], 0.6);
  } else if (w.saw(Ev.Fill, Which.I)) {
    w.chain(['fetch', 'ic', w.outer, 'fabric', 'mc'], 0.1, { color: 'mute', step: 0.25 });
    w.chain(['mc', 'fabric', w.outer, 'ic', 'fetch'], 1);
  } else if (w.outer === 'l2' && w.saw(Ev.Hit, Which.L2)) {
    w.chain(['l2', 'ic', 'fetch'], 0.2);
  } else {
    w.chain(['ic', 'fetch'], 0.2);
  }
}

function decodePackets(w: Wires, ev: BeatEvent): void {
  const dec = w.has('dec') ? 'dec' : `dec${ev.lane}`;
  w.chain(['rf', dec], 0.1);
  if (w.ooo) {
    w.chain([dec, 'rat'], 0.4);
  }
}

const unitId = (ev: BeatEvent): string => execUnit(opClass(ev.op), ev.id).toLowerCase();

function executePackets(w: Wires, ev: BeatEvent): void {
  const cls = opClass(ev.op);
  if (!w.ooo) {
    w.chain(['rf', 'lat1'], 0.1);
    if (cls === 'br') {
      w.chain(['lat1', 'br'], 0.4);
    }
    return;
  }
  w.chain(['sched', unitId(ev)], 0);
  if (cls === 'ld') {
    w.load(0.3, ev.dwell > 2);
  } else if (cls === 'st') {
    w.chain(['lsu', 'dc'], 0.3);
  }
}

function memoryPackets(w: Wires, ev: BeatEvent): void {
  const cls = opClass(ev.op);
  if (cls === 'ld') {
    w.load(0, ev.miss, Math.max(0, ev.dwell - 1));
  } else if (cls === 'st') {
    w.chain(['lsu', 'dc'], 0);
    w.chain(['dc', w.outer, 'fabric', 'mc'], 0.4, { step: 0.25 });
  }
}

/** What each stage code sends. */
const SENDERS = new Map<string, (w: Wires, ev: BeatEvent) => void>([
  ['F', fetchPackets],
  ['D', decodePackets],
  ['X', executePackets],
  ['M', memoryPackets],
  [
    'W',
    (w) => {
      w.chain(['wb', 'rf'], 0);
    },
  ],
  [
    'S',
    (w) => {
      w.chain(['disp', 'sched'], 0);
      w.chain(['disp', 'rob'], 0.1);
    },
  ],
  [
    'R',
    (w, ev) => {
      w.chain([unitId(ev), 'bus'], 0);
      w.chain(['bus', 'rob'], 0.4);
      w.chain(['bus', 'sched'], 0.4, { kinds: ['wakeup'] });
    },
  ],
  [
    'C',
    (w) => {
      w.chain(['rob', 'rf'], 0);
    },
  ],
  [
    'x',
    (w) => {
      w.chain(['br', 'npc'], 0, FLUSH);
      w.chain(['bus', 'npc'], 0, FLUSH);
    },
  ],
]);

/**
 * The packets a beat sends along the wires, coloured by the instruction that causes them (`inst`): its address going out to memory and the
 * instruction word coming back from RAM through the memory controller and the system bus (through the L2 and the instruction cache when
 * the CPU has them), operands read from the registers, a load asking the data cache and the data coming back (from RAM on a miss), a store
 * writing through to RAM, a result written back. `delay` is in cycles after the beat.
 */
export function packetsFor(plan: CpuPlan, ev: BeatEvent, ctx = NO_EVENTS): PacketPlan[] {
  const wires = new Wires(plan, ctx);
  SENDERS.get(ev.to)?.(wires, ev);
  return wires.out;
}
