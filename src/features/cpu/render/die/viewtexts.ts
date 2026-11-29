// The texts in the cells of the die (see dieview.ts): one pool for each block and layer, so each pass rewrites only what changed.

import type { Container } from 'pixi.js';
import { CellTexts } from './diepulse';

export class CellTextPool {
  private readonly pools = new Map<string, CellTexts>();

  constructor(
    private readonly texts: Container,
    private readonly dataTexts: Container,
  ) {}

  /** The pool of `id` (made on first use, on the data layer for `data:` ids), noted in `used`. */
  get(id: string, used?: Set<string>): CellTexts {
    used?.add(id);
    let ct = this.pools.get(id);
    if (!ct) {
      ct = new CellTexts(id.startsWith('data:') ? this.dataTexts : this.texts);
      this.pools.set(id, ct);
    }
    return ct;
  }

  /** Hide the texts of the pools whose id starts with `prefix` that this pass did not use. */
  hideUnused(prefix: string, used: Set<string>): void {
    for (const [id, ct] of this.pools) {
      if (id.startsWith(prefix) && !used.has(id)) {
        ct.hideFrom(0);
      }
    }
  }

  clear(): void {
    for (const ct of this.pools.values()) {
      ct.clear();
    }
    this.pools.clear();
  }
}
