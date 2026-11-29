// The data moving along the die's wires (see dieview.ts): packets in flight, and the wires still lit behind them.

import type { Graphics } from 'pixi.js';
import * as diepulse from './diepulse';
import type { OpClass, PacketPlan } from './motiontypes';
import { CYCLE_MS, classColor } from './viewvalues';
import { mix } from '@/core/render/ink';
import type { Theme } from '@/core/render/theme';

/** When packets are sent, and the class of the instruction that sends them (it sets their colour). */
export interface SendAt {
  T: Theme;
  now: number;
  cls: OpClass;
}

function packetColor(color: PacketPlan['color'], { T, cls }: SendAt): string {
  if (color === 'bad') {
    return T.bad;
  }
  return color === 'mute' ? mix(T.mute, classColor(T, cls), 0.45) : classColor(T, cls);
}

export class WireTraffic {
  private packets: diepulse.Packet[] = [];
  /** The wires lit behind the packets, by link id. */
  private readonly trails = new Map<string, diepulse.Trail>();

  send(plans: PacketPlan[], at: SendAt): void {
    for (const p of plans) {
      const color = packetColor(p.color, at);
      const t0 = at.now + p.delay * CYCLE_MS;
      const { packet, trail } = diepulse.packetOn(p.link, { reverse: p.reverse, t0, dur: CYCLE_MS * 1.1, color });
      this.packets.push(packet);
      this.trails.set(p.link.id, trail);
    }
  }

  clear(): void {
    this.packets = [];
    this.trails.clear();
  }

  draw(layers: { trail: Graphics; packet: Graphics }, at: diepulse.DrawAt & { ink: string }): void {
    diepulse.drawTrails(layers.trail, this.trails, at);
    this.packets = diepulse.drawPackets(layers.packet, this.packets, at);
  }
}
