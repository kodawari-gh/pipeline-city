import type { Theme } from '@/core/render/theme';
import * as diepulse from '../../../cpu/render/die/diepulse';
import type { Rect } from '../../../board/render/layout/layout';
import type { Pass } from './types';

// Writing into a pass over the symbols of a card.

/** The texts of block `id`, made on first use and marked as shown. */
export function textsOf({ c, used }: Pass, id: string): diepulse.CellTexts {
  let ct = c.cellTexts.get(id);
  if (!ct) {
    ct = new diepulse.CellTexts(c.texts);
    c.cellTexts.set(id, ct);
  }
  used.add(id);
  return ct;
}

export function light(pass: Pass, cells: readonly { rect: Rect; color: keyof Theme; a: number }[]): void {
  for (const l of cells) {
    pass.lit.push({ rect: l.rect, color: pass.T[l.color], a: l.a });
  }
}
