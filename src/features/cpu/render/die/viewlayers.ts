// The live layers of one floorplan and the parts that draw on them (see dieview.ts): bottom to top, faded in by zoom.

import { Container, Graphics } from 'pixi.js';
import type { DieArt } from './dieart';
import { QueueCells } from './viewcells';
import { Glyphs } from './viewglyphs';
import { Pulses } from './viewpulses';
import { CellTextPool } from './viewtexts';
import { bandAlpha, DEVICE_LOD, onBand, SHOWN } from '@/core/render/lod/lod';

export class DieLayers {
  readonly glowG = new Graphics();
  /** The outer blocks alive (uncore.ts). */
  readonly uncoreG = new Graphics();
  readonly dataG = new Graphics();
  readonly dataTexts = new Container();
  readonly cellLive = new Graphics();
  readonly glyphG = new Graphics();
  readonly texts = new Container();
  readonly trailG = new Graphics();
  readonly packetG = new Graphics();
  readonly tailG = new Graphics();
  readonly legend = new Container();
  readonly cellTexts = new CellTextPool(this.texts, this.dataTexts);
  readonly cells = new QueueCells(this.cellLive, this.cellTexts);
  readonly glyphs = new Glyphs(this.glyphG, this.cellTexts);
  readonly pulses = new Pulses(this.tailG);

  addTo(root: Container): void {
    root.addChild(
      this.glowG,
      this.uncoreG,
      this.dataG,
      this.dataTexts,
      this.cellLive,
      this.glyphG,
      this.texts,
      this.trailG,
      this.packetG,
      this.tailG,
      this.legend,
    );
  }

  /**
   * Levels of detail (lod.ts `DEVICE_LOD.die`): the die is a lit machine from far out (wires, cell arrays, symbols, pulses from about 0.3),
   * texts from 0.8, the second line of a block from 1.2. Each layer fades in over a short band instead of popping.
   */
  fade(art: DieArt, seen: number): void {
    const L = DEVICE_LOD.die;
    const layers: [Container, number][] = [
      [art.wires, L.wires],
      [art.cells, L.cells],
      [this.cellLive, L.cells],
      [this.glyphG, L.cells],
      [this.dataG, L.cells],
      [this.texts, L.texts],
      [this.dataTexts, L.dataTexts],
      [art.subs, L.subs],
      [this.packetG, L.packets],
      [this.uncoreG, L.packets],
      [this.trailG, L.packets],
      [this.legend, L.legend],
    ];
    for (const [node, from] of layers) {
      const a = bandAlpha(seen, onBand(from));
      node.alpha = a;
      node.visible = a > SHOWN;
    }
  }

  /** Draw the cells and the symbols again on the next frame. */
  invalidate(): void {
    this.cells.invalidate();
    this.glyphs.invalidate();
  }

  /** Clear what is painted on the die (the outer blocks keep their layer). */
  wipe(): void {
    for (const g of [this.glowG, this.dataG, this.cellLive, this.glyphG, this.packetG, this.trailG]) {
      g.clear();
    }
  }
}
