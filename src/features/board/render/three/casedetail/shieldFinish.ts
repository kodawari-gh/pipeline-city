// What closes the I/O shield (shield.ts), by its sheet: the stamped one's legacy ports and folded rim, a black one's printed labels.
import { mat } from '@/core/render/three/materials';
import { decalX } from '../casekit3d';
import { boxW } from './common';
import type * as shieldCtxTypes from './shieldCtx';
import { legacyPorts } from './shieldLegacy';
import { shieldPrint } from './shieldPrint';

export function finishShield({ g, x, s, stamped, plateM, tier, feat }: shieldCtxTypes.Shield): void {
  if (stamped) {
    legacyPorts(g, tier, plateM);
    // the folded rim round the stamped plate
    for (const [y0, y1, z0, z1] of [
      [s.y0, s.y1, s.z0, s.z0 + 14],
      [s.y0, s.y1, s.z1 - 14, s.z1],
      [s.y0, s.y0 + 14, s.z0, s.z1],
      [s.y1 - 14, s.y1, s.z0, s.z1],
    ] as const) {
      g.add(boxW({ x: [x - 14, x - 8], y: [-y1, -y0], z: [z0, z1] }, plateM));
    }
    return;
  }
  const print = shieldPrint(tier, feat, s);
  if (print) {
    const labels = mat(0xff_ff_ff, { map: print, transparent: true, roughness: 0.6, depthWrite: false });
    g.add(decalX(x - 9, s, -1, labels));
  }
}
