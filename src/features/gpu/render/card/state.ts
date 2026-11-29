import type * as pixi from 'pixi.js';
import type { GpuSnap } from '@/worker/game/types';
import type { EdgeFan } from '../../../room/render/desk/props/case';
import type { FanMotor } from '@/core/render/fanmotor';
import type * as diepulse from '../../../cpu/render/die/diepulse';
import type * as gpulayout from '../gpulayout';
import type * as gpuplayer from '../plan/gpuplayer';
import type { GpuLensView } from '../gpulensview';
import type { GpuBlock } from '../plan/gpuplan';

/** A graphics card of a scene: its slot, its visual and the board space origin of its PCB. */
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

/** The die's insides: a still plate, the live layers over it, and the texts. */
export interface CardLayers {
  inner: pixi.Container;
  dyn: pixi.Graphics;
  /** Blocks glowing while an instruction is in them, the symbols the instruction lights, their texts, the wires lit behind a packet, the packets. */
  glowG: pixi.Graphics;
  litG: pixi.Graphics;
  texts: pixi.Container;
  trailG: pixi.Graphics;
  packetG: pixi.Graphics;
  wires: pixi.Container;
  cells: pixi.Container;
  names: pixi.Container;
  subs: pixi.Container;
}

export interface CardTexts {
  linkText: pixi.Text;
  ctrText: pixi.Text;
  memText: pixi.Text;
}

export interface CardView extends CardLayers, CardTexts {
  slot: string;
  plan: gpulayout.GpuPlan;
  root: pixi.Container;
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
