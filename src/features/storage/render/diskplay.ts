import type { Graphics } from 'pixi.js';
import * as diePulse from '../../cpu/render/die/diepulse';
import type { Theme } from '@/core/render/theme';
import { accentOf } from './diskart';
import { drawAct, drawBlockGlow } from './diskplaydraw';
import * as diskPlayer from './diskplayer';
import type { Script } from './steps';

// The drive's cutaway at work: what `diskplayer.ts` says the drive is doing right now, drawn the way the CPU die shows its instructions. Packets run along the
// links of the step (a command is small, data is big), the blocks that work glow, the die cell being sensed or programmed fills as the step goes on, the arm of
// a hard disk seeks, a marker sweeps the ring until the sector comes round, and the head's line runs to the cell it reads or writes. A drive that runs no
// command shows nothing moving: the capacity map and the architecture stand still.

/** The drive to draw, and the theme. */
type Scene = diskPlayer.Drive & { T: Theme };

/** The graphics a frame draws into: the glows and cells, the trails and the packets. */
export interface Layers {
  liveG: Graphics;
  trailG: Graphics;
  packetG: Graphics;
}

/** The colour of a packet: data in the colour of its direction, a command or an address in the metal's. */
function packetColor(T: Theme, s: diskPlayer.Spawn): string {
  if (!s.data) {
    return T.alu;
  }
  return s.write ? T.ld : T.st;
}

export class DiskPlay {
  readonly player = new diskPlayer.DiskPlayer();
  private clock = 0;
  private packets: diePulse.Packet[] = [];
  private readonly trails = new Map<string, diePulse.Trail>();

  /** The drive's newest commands (a snapshot). */
  ingest(drive: diskPlayer.Drive, feed: diskPlayer.Feed): void {
    this.player.ingest(drive, feed);
  }

  /** What the drive is doing now, in words (empty when idle). */
  label(): string {
    const n = this.player.now;
    if (!n) {
      return '';
    }
    const { step } = diskPlayer.stepAt(n.script, n.t),
      c = n.script.cmd;
    return `${c.op === 'w' ? 'WRITE' : 'READ'} #${c.lba}: ${step.label}`;
  }

  /** The head's track now (the arm's place). */
  get track(): number {
    return this.player.track;
  }

  /** Whether anything is moving: a script plays or packets are in flight. */
  get busy(): boolean {
    return this.player.playing || this.packets.length > 0 || this.trails.size > 0;
  }

  /** Advances by `dtMs` and draws into the layers; all three are cleared first. */
  frame(dtMs: number, scene: Scene, { liveG, trailG, packetG }: Layers): void {
    this.clock += dtMs;
    this.send(this.player.step(dtMs), scene);
    liveG.clear();
    trailG.clear();
    packetG.clear();
    const n = this.player.now;
    if (n) {
      this.glow(liveG, scene, n);
    }
    diePulse.drawTrails(trailG, this.trails, { now: this.clock, zoom: 1 });
    this.packets = diePulse.drawPackets(packetG, this.packets, { now: this.clock, zoom: 1, ink: scene.T.ink });
    for (const [k, t] of this.trails) {
      if (this.clock - t.t0 > 1600) {
        this.trails.delete(k);
      }
    }
  }

  /** A packet and its trail on the link of each spawn. */
  private send(spawns: readonly diskPlayer.Spawn[], { T, plan }: Scene): void {
    for (const s of spawns) {
      const l = plan.links.find((x) => x.id === s.id);
      if (!l) {
        continue;
      }
      const { packet, trail } = diePulse.packetOn(
        { id: l.id, lanes: s.data ? l.lanes : 1, pts: l.pts },
        { reverse: s.rev, t0: this.clock, dur: Math.max(120, s.dur * 0.9), color: packetColor(T, s) },
      );
      this.packets.push(packet);
      this.trails.set(`${l.id}${s.rev ? '<' : '>'}`, trail);
    }
  }

  private glow(g: Graphics, { T, kind, plan }: Scene, { script, t }: { script: Script; t: number }): void {
    const { step, p } = diskPlayer.stepAt(script, t),
      color = script.cmd.op === 'w' ? T.ld : T.st,
      pulse = 0.5 + 0.5 * Math.sin(this.clock / 90);
    drawBlockGlow(g, plan, { blocks: step.blocks, accent: accentOf(T, kind), pulse });
    drawAct(g, { T, plan, script, t, step: step.kind, p, color });
  }
}
