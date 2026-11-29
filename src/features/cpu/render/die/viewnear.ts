// The near layer of one floorplan view (dieview.ts): the still art of `dieart.ts`, the live layers over it and the colour key.

import type { Container } from 'pixi.js';
import type { Theme } from '@/core/render/theme';
import type { CpuPlan } from '../core/cpuplan';
import * as dieart from './dieart';
import { DieLayers } from './viewlayers';
import { buildLegend, clearLegend } from './viewlegend';

/** Where the near layer is built, with which theme, and what of it is drawn. */
export interface NearBuild {
  root: Container;
  T: Theme;
  /** Draw the still art. */
  still: boolean;
  /** Draw the colour key under the die. */
  legendOn: boolean;
}

export class NearLayer {
  readonly layers = new DieLayers();
  private art: dieart.DieArt | null = null;

  /** Build (or rebuild) the near layer of a plan under the live layers. */
  build(plan: CpuPlan, { root, T, still, legendOn }: NearBuild): void {
    this.dropArt();
    this.art = dieart.dieNear(T, plan);
    this.art.root.renderable = still;
    root.addChildAt(this.art.root, 0);
    this.layers.uncoreG.clear();
    this.layers.invalidate();
    clearLegend(this.layers.legend);
    if (legendOn) {
      buildLegend(this.layers.legend, T, plan);
    }
  }

  /** The layers fade in or out by the zoom the die is seen at. */
  fade(seen: number): void {
    if (this.art) {
      this.layers.fade(this.art, seen);
    }
  }

  clear(): void {
    this.dropArt();
    this.art = null;
    clearLegend(this.layers.legend);
    this.layers.wipe();
    this.layers.glyphs.invalidate();
  }

  private dropArt(): void {
    this.layers.pulses.clear();
    this.layers.cellTexts.clear();
    this.art?.root.destroy({ children: true });
  }
}
