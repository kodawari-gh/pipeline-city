// The nodes and state of one module of the board's secure modules (`tpmview.ts`): built once per scene.
import { Container, Graphics } from 'pixi.js';
import type { Theme } from '@/core/render/theme';
import type * as diepulse from '../../cpu/render/die/diepulse';
import type { Rect } from '../../cpu/render/core/cpuplan';
import { tpmFar, tpmNear } from './tpmart';
import { tpmGlyphArea } from './tpmgeom';
import { TpmPlayer } from './tpmplayer';
import { tpmCover } from './moduleArt';
import * as tpmlayout from './tpmlayout';
import type { TpmBlock } from './tpmplan';

export interface TpmScene {
  slot: string;
  visual: string;
  hdr: Rect;
}

/** The die's layers, in its own units. */
interface DieNodes {
  /** The die in its own units, scaled into the band. */
  die: Container;
  glowG: Graphics;
  dyn: Graphics;
  litG: Graphics;
  texts: Container;
  trailG: Graphics;
  packetG: Graphics;
  names: Container;
  subs: Container;
}

export interface ModuleView extends DieNodes {
  slot: string;
  geo: tpmlayout.TpmGeo;
  /** The 3D view's (see `TpmView`). */
  bare: boolean;
  root: Container;
  cover: Container;
  /** The padlock on the lid, always there. */
  badge: Graphics;
  cellTexts: Map<string, diepulse.CellTexts>;
  packets: diepulse.Packet[];
  trails: Map<string, diepulse.Trail>;
  glow: Map<string, { v: number; color: string }>;
  /** The phase last sent along the wires (command and phase), so a packet leaves once. */
  sent: string;
  /** The glyph areas and symbols' options of the blocks, in die units. */
  areas: { b: TpmBlock; a: Rect }[];
  opt: { stages: number; rounds: number; keys: number };
  player: TpmPlayer;
  sig: string;
  locked: boolean | null;
}

function buildDie(T: Theme, geo: tpmlayout.TpmGeo): DieNodes {
  const die = new Container(),
    plate = new Graphics();
  die.position.set(geo.die.x, geo.die.y);
  die.scale.set(geo.scale);
  tpmFar(plate, T, geo.plan);
  const near = tpmNear(T, geo.plan);
  die.addChild(plate, near.wires, near.cells);
  const glowG = new Graphics(),
    dyn = new Graphics(),
    litG = new Graphics(),
    texts = new Container(),
    trailG = new Graphics(),
    packetG = new Graphics();
  die.addChild(glowG, dyn, litG, texts, trailG, packetG, near.names, near.subs);
  return { die, glowG, dyn, litG, texts, trailG, packetG, names: near.names, subs: near.subs };
}

/** A module's nodes (its `root` is not yet attached) and its fresh state. */
export function buildModule(T: Theme, s: TpmScene, bare: boolean): ModuleView {
  const geo = tpmlayout.tpmGeo(s.visual, s.hdr),
    { plan } = geo,
    root = new Container(),
    nodes = buildDie(T, geo);
  const cover = tpmCover(T, s.visual, geo.band),
    badge = new Graphics();
  root.addChild(nodes.die, cover, badge);
  if (bare) {
    cover.renderable = false;
  }
  const opt = { stages: plan.input.hashStages, rounds: plan.input.quoteRounds, keys: plan.input.keys };
  const areas = plan.blocks.flatMap((b) => {
    const a = tpmGlyphArea(b);
    return a ? [{ b, a }] : [];
  });
  return {
    ...nodes,
    slot: s.slot,
    geo,
    bare,
    root,
    cover,
    badge,
    cellTexts: new Map(),
    packets: [],
    trails: new Map(),
    glow: new Map(),
    sent: '',
    areas,
    opt,
    player: new TpmPlayer(),
    sig: '',
    locked: null,
  };
}
