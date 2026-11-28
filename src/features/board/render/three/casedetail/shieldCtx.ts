// What the I/O shield's parts share (shield.ts): the plate as it is built, its materials, and the pressed details round an opening.
import { Group } from 'three';
import type * as threeTypes from 'three';
import { mat } from '@/core/render/three/materials';
import { tag } from '@/core/render/three/pick';
import type { BoardFeatures } from '@/features/board/sim/specs';
import { BOARD_Z } from '@/features/room/render/three/roomplan';
import { IO_PORTS } from '../../layout/boardlayout';
import { CASE } from '../../layout/layout';
import { fitted, IO_HALF, IO_Z } from '../boardhw3d';
import { wallX } from '../casekit3d';
import type * as casekit3dTypes from '../casekit3d';
import { black, boxW, plateSpan, steel } from './common';

/** The shield being built: its group, its place, its span, whether it is the loose stamped one, its materials, and the board it belongs to. */
export interface Shield {
  g: Group;
  x: number;
  s: casekit3dTypes.Span;
  stamped: boolean;
  plateM: threeTypes.MeshStandardMaterial;
  hole: threeTypes.Material;
  shell: threeTypes.MeshStandardMaterial;
  gold: threeTypes.Material;
  tier: number;
  feat: BoardFeatures;
}

/** An opening of the shield: world y and depth. */
export interface Mouth {
  y0: number;
  y1: number;
  z0: number;
  z1: number;
}

/** The plate with nothing on it. */
export function newShield(feat: BoardFeatures, tier: number): Shield {
  const g = tag(new Group(), 'io'),
    { x } = CASE,
    Z = BOARD_Z,
    s = plateSpan(),
    stamped = tier <= 1;
  // (stamped sheet is smooth satin steel, not brushed)
  const plateM = stamped
    ? mat(0xb9_ba_bf, { metalness: 0.65, roughness: 0.46 })
    : mat(0x13_15_18, { metalness: 0.35, roughness: 0.5 });
  // (the plate is open behind the RJ45's mouth, which runs on through the wall into the jack)
  const rj45 = IO_PORTS.filter((p) => p.kind === 'rj45' && fitted(p, feat)).map((p): casekit3dTypes.Span => ({
    y0: p.y - IO_HALF.rj45 + 4,
    y1: p.y + IO_HALF.rj45 - 4,
    z0: Z + IO_Z.rj45[0] + 4,
    z1: Z + IO_Z.rj45[1] - 4,
  }));
  g.add(wallX(x - 8, x, s, rj45, plateM));
  const hole = black(),
    shell = steel(),
    gold = mat(0xd4_af_5f, { metalness: 0.9, roughness: 0.34 });
  return { g, x, s, stamped, plateM, hole, shell, gold, tier, feat };
}

/** An embossed rim round an opening on the stamped plate; `open`: a frame round it, for a mouth that runs on through the plate. */
export function rim({ g, x, stamped, plateM }: Shield, { y0, y1, z0, z1 }: Mouth, open = false): void {
  if (!stamped) {
    return;
  }
  if (open) {
    const frame = { y0: -y1 - 14, y1: -y0 + 14, z0: z0 - 14, z1: z1 + 14 };
    const inner = { y0: -y1 + 4, y1: -y0 - 4, z0: z0 + 4, z1: z1 - 4 };
    g.add(wallX(x - 11, x - 8, frame, [inner], plateM));
  } else {
    g.add(boxW({ x: [x - 11, x - 8], y: [y0 - 14, y1 + 14], z: [z0 - 14, z1 + 14] }, plateM));
  }
}

/** EMI fingers: springy tongues cut from the opening's long edges, bent in against the connector's shell (they lie along its sides). */
export function fingers({ g, x, stamped, plateM }: Shield, { y0, y1, z0, z1 }: Mouth): void {
  if (!stamped) {
    return;
  }
  for (const z of [
    [z0 - 4, z0],
    [z1, z1 + 4],
  ] as const) {
    for (let k = 0; k < 3; k++) {
      const y = y0 + ((k + 0.5) * (y1 - y0)) / 3;
      g.add(boxW({ x: [x - 16, x - 10], y: [y - 8, y + 8], z }, plateM));
    }
  }
}
