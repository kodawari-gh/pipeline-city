// The CPU die in motion (docs/DIE.md "Motion" and "What is stored"). It draws the near layer of the die (traces, cell arrays, names;
// `dieart.ts`) faded in by zoom, and plays back the engine's recent cycles in slow motion (`diemotion.ts`):
//  - instruction chips glide from block to block along the die's own wires, and everything that moves because of an instruction is
//    painted in the colour of its class (arithmetic, multiply, load, store, branch): the address going out to memory, the instruction
//    word coming back from RAM, the operands read from the registers, the data of a load, the result written back; the wire stays lit
//    behind it for a moment, so the path an instruction took can be read off the die;
//  - the register file, the cache lines and the predictor counters show what they hold, and change when the replay writes them;
//  - blocks glow while an instruction is in them, the clock beats once per cycle.
// A snapshot is a sampled instant: the replay is a slow-motion sample of the run.
//
// This file holds the view itself. What it draws on is in `viewstage.ts` (with the near layer, `viewnear.ts`); the live layers are in
// `viewlayers.ts`; what a beat of the replay sends and flashes in `viewbeats.ts`; then wires and packets (`viewwires.ts`), block glow
// (`viewlights.ts`), pulses (`viewpulses.ts`), queue cells (`viewcells.ts`), block symbols (`viewglyphs.ts`), stored state
// (`viewstorage.ts`), the scrubber (`viewscrub.ts`) and the colour key (`viewlegend.ts`).

import { Container } from 'pixi.js';
import type { CpuPlan } from '../core/cpuplan';
import { Player } from './diemotion';
import type { MemoryTouch } from './dietraffic';
import * as uncorefx from './uncore';
import { publishScrub, seekScrub } from './viewscrub';
import { ViewStage } from './viewstage';
import type { PipeSnap } from '../../sim/pipesnap';
import type { Theme } from '@/core/render/theme';

export type { MemoryTouch } from './dietraffic';

/** The live view of one floorplan: the single-core die, or one core tile of a multicore die (`DieView` in diemulti.ts holds the tiles and the shared part). */
export class PlanView {
  readonly root = new Container();
  /** Draw the colour key under the die (off for a core tile). */
  legendOn = true;
  /** Whether this view tells the Trace panel's scrubber what it can show (on a multicore die only the selected core's view does). */
  scrubLead = true;
  /** Draw the near layer's still art (off in 3D: the die's baked face has it, three/chips3d.ts). */
  still = true;
  /** Told every time the CPU reaches out to RAM or a device's window (a fetch, a load, a store), for the sticks and the cards (set by chips3d.ts). */
  onMemory: ((e: MemoryTouch) => void) | null = null;
  /** Told when the replay takes an interrupt, with its line (`IRQ`): the board lights the path the device's signal came along. */
  onInterrupt: ((line: number) => void) | null = null;
  T!: Theme;
  private plan: CpuPlan | null = null;
  /** What the replay moves on: the plan, or for a core tile also the shared blocks and the wires out to them. */
  private motion: CpuPlan | null = null;
  private player: Player | null = null;
  private running = false;
  private z = 1;
  /** The zoom the die is seen at (lod.ts `seenZoom`): the layers fade on it, the line widths on `z`. */
  private zSeen = 1;
  private readonly stage = new ViewStage();
  private readonly uncore = new uncorefx.UncoreFx();

  constructor() {
    this.stage.near.layers.addTo(this.root);
  }

  /**
   * Build (or rebuild, on a theme change) the near layer of a plan. `motion` is the plan the replay moves on when it is more than the one
   * drawn: a core tile of a multicore die also knows the shared blocks and the wires out to them (`splitPlan`), so packets and flashes
   * reach them.
   */
  setPlan(T: Theme, plan: CpuPlan, motion: CpuPlan = plan): void {
    this.T = T;
    this.plan = plan;
    this.motion = motion;
    this.stage.near.build(plan, { root: this.root, T, still: this.still, legendOn: this.legendOn });
    this.stage.reset(motion);
    this.player = new Player(motion);
    this.uncore.clear();
    this.setZoom(this.z, this.zSeen);
  }

  /** No CPU in the socket. */
  clear(): void {
    this.plan = null;
    this.motion = null;
    this.player = null;
    this.stage.clear();
  }

  /** The die is seen at zoom `seen` (`z` sets the line widths): the layers fade in or out. */
  setZoom(z: number, seen: number = z): void {
    this.z = z;
    this.zSeen = seen;
    this.stage.near.fade(seen);
  }

  /** A new snapshot of this plan's pipeline: its trace and stored state join the replay; nothing is drawn here (frame() draws). */
  update(pipe: PipeSnap | null): void {
    const { plan, player } = this;
    if (!plan || !player) {
      return;
    }
    if (!pipe?.trace) {
      // no machine running: the replay stops and the chips go
      if (this.running) {
        player.reset();
        this.stage.halt();
        this.running = false;
      }
      return;
    }
    this.running = true;
    player.push(pipe.trace, pipe.stored);
  }

  /**
   * The CPU read or wrote a register of a unit on the die: the interrupt controller, the timer, the MPU, or the MMU (whose TLB block
   * flashes). A packet runs along the unit's system-bus wire (out for a write, back for a read) and the block flashes. `now` is game ms.
   */
  poke(unit: 'intc' | 'timer' | 'mpu' | 'mmu', write: boolean, now: number): void {
    const plan = this.motion;
    if (!plan) {
      return;
    }
    this.stage.poke(plan, { unit, write, now, T: this.T });
  }

  /** A core's access reached an outer unit (told by board.ts from the address): its block shows it. */
  touchUnit(unit: uncorefx.UncoreUnit, now: number, access: { write: boolean; addr?: number }): void {
    this.uncore.touch(unit, now, access);
  }

  /** Paint the outer blocks only: what a multicore die's shared part does each frame (its replay has nothing to play; the tiles hold the cores). */
  frameUncore(now: number, draw = true): void {
    const g = this.stage.near.layers.uncoreG;
    g.clear();
    if (draw && this.plan && g.visible) {
      this.uncore.draw(g, this.plan.blocks, { T: this.T, now });
    }
  }

  /** The machine's readings for the outer blocks (power, temperature, clock, coherence counters). */
  setUncore(input: uncorefx.UncoreInput | null, now: number): void {
    this.uncore.set(input, now);
  }

  /**
   * Draw one frame at game time `now` (ms). `draw` false (the die is out of view or faded out): the replay still runs and feeds the sticks
   * and the interrupt hook, but nothing is drawn.
   */
  frame(now: number, paused = false, draw = true): void {
    const { plan, motion, player, stage } = this;
    if (!plan || !motion || !player) {
      return;
    }
    // a paused game can be scrubbed: the Trace panel names a cycle and the die shows the machine at it
    if (seekScrub(player, paused)) {
      stage.rewind();
    }
    const fr = player.update(now, paused);
    if (this.scrubLead) {
      publishScrub(player);
    }
    stage.beats(motion, { T: this.T, now, hooks: this }, fr);
    if (draw) {
      stage.paint(fr, { drawn: plan, motion, player }, { T: this.T, now, zoom: this.z });
      this.frameUncore(now);
    } else {
      stage.drop();
    }
  }
}
