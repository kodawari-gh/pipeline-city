// gpu2: one SM, no caches.

import type { WarpConfig } from './engine';
import { SmEngine } from './warp';
import { must } from '../must';

export class WarpEngine extends SmEngine {
  constructor(cfg: WarpConfig) {
    super({
      sms: 1,
      warps: cfg.warps,
      lanes: cfg.lanes,
      memBytes: cfg.memBytes,
      banks: cfg.banks,
      mem: { lineWords: cfg.lineWords, globalLatency: cfg.globalLatency },
    });
  }
  /** Instructions issued by each warp. */
  get issued(): number[] {
    return must(this.cores[0], 'SM').issued;
  }
}
