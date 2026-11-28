/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
// The parts of one drive's node in `diskview.ts`: what it holds and how its layers are made. `diskpaint.ts` draws on them.

import * as PIXI from 'pixi.js';
import type { StorageSnap } from '@/worker/game/types';
import { label } from '@/core/render/ink';
import type { Theme } from '@/core/render/theme';
import { DiskPlay } from './diskplay';
import type { Rect } from '../../cpu/render/core/cpuplan';
import * as diskArt from './diskart';
import * as diskFloor from './diskfloor';
import * as planCells from './diskplan';
import type { DriveKind } from './drives';

const TEXT_LINES = 26;
/** The capacity the cutaway of each tier is planned for, in KB. */
const PICTURE_KB: Record<DriveKind, number> = { hdd: 96, 'ssd-sata': 64, 'ssd-nvme': 128 };

/** A drive the scene places on the board. */
export interface DiskScene {
  slot: string;
  deviceId: string;
  kind: DriveKind;
  body: Rect;
}

export interface DriveView {
  slot: string;
  deviceId: string;
  kind: DriveKind;
  body: Rect;
  plan: diskFloor.DiskPlan;
  root: PIXI.Container;
  /** The fill bar of the far view, in the drive's local units. */
  bar: PIXI.Graphics;
  /** The cutaway: the die-style floor and blocks, the capacity map, then the architecture over it. */
  cut: PIXI.Container;
  mapG: PIXI.Graphics;
  /** The platter's turning (a hard disk only) and the angle it has turned to. */
  spinG: PIXI.Graphics;
  spin: number;
  arch: PIXI.Container;
  dataG: PIXI.Graphics;
  trailG: PIXI.Graphics;
  packetG: PIXI.Graphics;
  names: PIXI.Container;
  subs: PIXI.Container;
  /** The counter tier: a backdrop, bars, and a pool of texts. */
  panel: PIXI.Container;
  panelG: PIXI.Graphics;
  texts: PIXI.Text[];
  snap: StorageSnap | null;
  cells: planCells.Cell[];
  /** What the drive's commands make it do, replayed step by step (diskplay.ts, diskplayer.ts). */
  play: DiskPlay;
  liveG: PIXI.Graphics;
  sig: string;
  panelSig: string;
}

type CutawayNodes = Pick<DriveView, 'cut' | 'mapG' | 'spinG' | 'arch' | 'dataG' | 'liveG' | 'trailG' | 'packetG'>;

/** The cutaway's nodes: the die-style floor, the capacity map, the platter's turning and the architecture with its live layers. */
function cutawayNodes(art: diskArt.StaticArt): CutawayNodes {
  const cut = new PIXI.Container(),
    arch = new PIXI.Container();
  const mapG = new PIXI.Graphics(),
    spinG = new PIXI.Graphics(),
    dataG = new PIXI.Graphics(),
    liveG = new PIXI.Graphics(),
    trailG = new PIXI.Graphics(),
    packetG = new PIXI.Graphics();
  arch.addChild(art.blocks, art.near.wires, dataG, liveG, trailG, packetG, art.near.names, art.near.subs);
  cut.addChild(art.far, mapG, spinG, arch);
  return { cut, mapG, spinG, arch, dataG, liveG, trailG, packetG };
}

/** The counter tier's nodes: a backdrop and a pool of hidden texts, sized for a drive `h` high. */
function panelNodes(T: Theme, h: number): Pick<DriveView, 'panel' | 'panelG' | 'texts'> {
  const panel = new PIXI.Container(),
    panelG = new PIXI.Graphics();
  panel.addChild(panelG);
  const texts: PIXI.Text[] = [];
  for (let i = 0; i < TEXT_LINES; i++) {
    const t = label('', 0, 0, Math.max(8, h * 0.05), T.ink, { anchor: [0, 0.5] });
    t.visible = false;
    texts.push(t);
    panel.addChild(t);
  }
  return { panel, panelG, texts };
}

/** The node of one drive of the scene, with its static art made and its live layers empty. */
export function buildDrive(T: Theme, s: DiskScene): DriveView {
  const { w, h } = s.body,
    cells = Math.ceil((PICTURE_KB[s.kind] * 1024) / 256 / planCells.CELL_BLOCKS),
    plan = diskFloor.diskPlan(s.kind, { w, h }, cells);
  const root = new PIXI.Container(),
    art = diskArt.diskStatic(T, s.kind, plan);
  root.position.set(s.body.x, s.body.y);
  // an invisible rectangle gives the node its bounds (the LoD places it by them)
  const hit = new PIXI.Graphics().rect(0, 0, w, h).fill({ color: '#000000', alpha: 0 });
  const bar = new PIXI.Graphics(),
    cutaway = cutawayNodes(art),
    counterTier = panelNodes(T, h);
  root.addChild(hit, bar, cutaway.cut, counterTier.panel);
  return {
    slot: s.slot,
    deviceId: s.deviceId,
    kind: s.kind,
    body: s.body,
    plan,
    root,
    bar,
    ...cutaway,
    ...counterTier,
    spin: 0,
    names: art.near.names,
    subs: art.near.subs,
    snap: null,
    cells: [],
    play: new DiskPlay(),
    sig: '',
    panelSig: '',
  };
}
