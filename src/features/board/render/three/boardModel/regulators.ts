// The regulators of the board model (boardmodel3d.ts): each phase's choke and power stage, the CPU's and the memory's in their own groups (each is
// picked as one), and the slot hardware.
import { Group } from 'three';
import type * as geometryTypes from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { tag } from '@/core/render/three/pick';
import { BOARD_Z } from '@/features/room/render/three/roomplan';
import type { Solid } from '../../boardParts';
import { GEO } from '../../layout/layout';
import { slotHardware } from '../boardhw3d';
import type { BoardCtx } from './ctx';

const inside = (rs: readonly geometryTypes.RectLike[], { x, y }: Solid): boolean =>
  rs.some((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);

interface Groups {
  vrm: Group;
  vrm2: Group;
  board: Group;
}

/** The group of a phase part: the CPU's regulator, the memory's, or else the board. */
function groupOf(p: Solid, { vrm, vrm2, board }: Groups): Group {
  if (inside(GEO.vrmPhases, p)) {
    return vrm;
  }
  return inside(GEO.dPhases, p) ? vrm2 : board;
}

export function addRegulators({ g, solids, filled, chip, up }: BoardCtx): void {
  const vrm = tag(new Group(), 'vrm'),
    vrm2 = tag(new Group(), 'vrm2'),
    choke = mat(0x2a_2d_32, { metalness: 0.35, roughness: 0.45 });
  for (const p of solids) {
    if (p.kind === 'choke' || p.kind === 'stage') {
      const ch = p.kind === 'choke';
      up({
        parent: groupOf(p, { vrm, vrm2, board: g }),
        r: { x: p.x - p.w / 2, y: p.y - p.h / 2, w: p.w, h: p.h },
        z0: BOARD_Z,
        z1: BOARD_Z + (ch ? 150 : 40),
        side: ch ? choke : chip,
        bevel: ch ? 14 : 6,
      });
    }
  }
  g.add(vrm, vrm2, slotHardware(filled.has('cpu0')));
}
