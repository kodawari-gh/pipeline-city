import { Container, Graphics } from 'pixi.js';
import type { Theme } from '@/core/render/theme';
import type * as diepulse from '../../cpu/render/die/diepulse';
import type { Rect } from '../../cpu/render/core/cpuplan';
import { npuFar, npuNear } from './npuart';
import { npuGlyphArea } from './npuglyph';
import { NpuPlayer } from './npuplayer';
import type { NpuBlock } from './npuplan';
import { npuCover } from '@/core/render/accelart';
import * as npulayout from './npulayout';

// One AI card of the board: where it sits, what is drawn once (the still die and its lid) and what the view keeps of it from frame to frame.

export interface NpuScene {
  slot: string;
  visual: string;
  origin: { x: number; y: number };
}

/** The CPU's latest access through the window: a register row, or the stretch of card memory (`reg` -1). */
export interface CardTouch {
  store: boolean;
  reg: number;
  lo: number;
  hi: number;
  at: number;
}

export interface CardView {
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
  touch: CardTouch | null;
  sentAt: Map<string, number>;
  /** The look last drawn while the card sits idle, so a still card costs nothing. */
  sig: string;
}

/** The blocks that draw a glyph, each with its glyph area (die units). */
const glyphAreas = (blocks: readonly NpuBlock[]): { b: NpuBlock; a: Rect }[] =>
  blocks.flatMap((b) => {
    const a = npuGlyphArea(b);
    return a ? [{ b, a }] : [];
  });

/** The view of the card at `s`. `bare` draws only what moves (the 3D view bakes the still die into the card's face). */
export function buildCard(T: Theme, s: NpuScene, bare: boolean): CardView {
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
  if (bare) {
    for (const n of [plate, near.wires, near.cells, near.names, near.subs, cover]) {
      n.renderable = false;
    }
  }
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
