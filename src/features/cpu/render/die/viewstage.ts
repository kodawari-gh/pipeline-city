// What one floorplan view (dieview.ts) draws on: the near layer, the packets on the wires, the block glow and the marks the beats leave.

import type { Theme } from '@/core/render/theme';
import type { CpuPlan } from '../core/cpuplan';
import type { Player } from './diemotion';
import type { Frame } from './motiontypes';
import { playBeats } from './viewbeats';
import { BlockLights } from './viewlights';
import { Marks } from './viewmarks';
import { NearLayer } from './viewnear';
import { drawStored } from './viewstorage';
import { WireTraffic } from './viewwires';

/** What a frame is painted from: the plan on screen, the one the replay moves on, and the replay itself. */
export interface Scene {
  drawn: CpuPlan;
  motion: CpuPlan;
  player: Player;
}

/** A load or store of a register of a unit on the die, at game time `now` (ms). */
export interface Poke {
  unit: 'intc' | 'timer' | 'mpu' | 'mmu';
  write: boolean;
  now: number;
  T: Theme;
}

/** What a beat is played with: the theme, the instant and who is told. */
type BeatWith = Pick<Parameters<typeof playBeats>[0], 'T' | 'now' | 'hooks'>;

export class ViewStage {
  readonly near = new NearLayer();
  private readonly marks = new Marks();
  private readonly wires = new WireTraffic();
  private readonly lights = new BlockLights();

  /** A new plan: nothing of the last one stays lit or on its way. */
  reset(motion: CpuPlan): void {
    this.lights.reset(motion.blocks);
    this.wires.clear();
    this.marks.reset();
  }

  /** No CPU in the socket. */
  clear(): void {
    this.near.clear();
    this.wires.clear();
  }

  /** The machine stopped: the chips go. */
  halt(): void {
    this.near.layers.pulses.clear();
    this.near.layers.invalidate();
  }

  /** The replay jumped (a scrub): the packets on their way are dropped and everything is drawn fresh. */
  rewind(): void {
    this.wires.clear();
    this.near.layers.invalidate();
  }

  /** A packet runs along the unit's system-bus wire (out for a write, back for a read) and the block flashes. */
  poke(motion: CpuPlan, { unit, write, now, T }: Poke): void {
    this.marks.sys.set(`mm:${unit}`, now);
    const link = motion.links.find((l) => l.id === `fab-${unit}`);
    if (link) {
      this.wires.send([{ link, reverse: !write, delay: 0, color: 'inst' }], { T, now, cls: 'ld' });
    }
  }

  /** Beats: packets on the wires, flashes, reads of the register file, the memory sticks told. */
  beats(motion: CpuPlan, { T, now, hooks }: BeatWith, fr: Frame): void {
    playBeats({ plan: motion, marks: this.marks, wires: this.wires, T, now, hooks }, fr);
  }

  /** The instructions (pulses between blocks) and everything inside the blocks (glyphs, cells, glow). */
  paint(fr: Frame, scene: Scene, { T, now, zoom }: { T: Theme; now: number; zoom: number }): void {
    const { marks } = this,
      { layers } = this.near;
    layers.pulses.draw([...fr.fading, ...fr.chips], T);
    this.lights.draw(layers.glowG, { chips: fr.chips, plan: scene.motion, flash: marks.flash, T, now });
    layers.cells.draw(scene.drawn, scene.player, T);
    layers.glyphs.draw(scene.drawn, scene.player, T);
    drawStored(scene, fr.store, { g: layers.dataG, T, now, marks, texts: layers.cellTexts });
    this.wires.draw({ trail: layers.trailG, packet: layers.packetG }, { now, zoom, ink: T.ink });
  }

  /** What was drawn is dropped and the signatures reset, so the first frame back in view draws everything fresh. */
  drop(): void {
    const { layers } = this.near;
    layers.pulses.clear();
    this.lights.clear();
    this.wires.clear();
    layers.wipe();
    layers.uncoreG.clear();
    layers.invalidate();
  }
}
