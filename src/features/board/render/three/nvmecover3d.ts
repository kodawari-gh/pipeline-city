// The cover over the NVMe stick's packages (see the header of nvme3d.ts): a heat sink (nvmesink3d.ts) or a draped label, which fades first.
import { Group } from 'three';
import type * as threeTypes from 'three';
import { smooth } from '@/core/render/lod/lod';
import { fadeTree } from '@/core/render/three/artlod';
import { lowDetail } from '@/core/render/three/detail';
import { mat } from '@/core/render/three/materials';
import { COVER_BAND } from './chipdie3d';
import type * as chipdie3dTypes from './chipdie3d';
import { MM, drape } from './pcbkit3d';
import type * as pcbkit3dTypes from './pcbkit3d';
import { NVME_Z, stickRect } from './nvmeframe3d';
import type * as nvmeframe3dTypes from './nvmeframe3d';
import { labelTex } from './nvmelabel3d';
import { heatsink } from './nvmesink3d';

const z1 = NVME_Z.top;
/** A passive's height, by its package. */
const HEIGHT: Record<pcbkit3dTypes.Passive['pkg'], number> = {
  '0201': 7,
  '0402': 11.5,
  '0603': 18,
  '0805': 23,
  '1206': 28,
};

/** What the stick wears: its look, its packages and passives, the die host that fades the cover. */
interface Worn {
  look: nvmeframe3dTypes.NvmeLook;
  chips: nvmeframe3dTypes.StickParts;
  parts: pcbkit3dTypes.Passive[];
  dies: chipdie3dTypes.DieHost | undefined;
}

/** What stands under the label: the DRAM, the NAND and the passives in its reach. */
function bumpsUnder(L: { x: number; w: number }, { chips, parts }: Worn): pcbkit3dTypes.Bump[] {
  return [
    { r: chips.dram, top: z1 + MM, fall: 2.2 * MM },
    ...chips.nand.map((r) => ({ r, top: z1 + 1.25 * MM, fall: 2.2 * MM })),
    ...parts
      .filter((p) => p.x > L.x - 20 && p.x < L.x + L.w + 20)
      .map((p) => ({
        r: { x: p.x - 10, y: p.y - 6, w: 20, h: 12 },
        top: z1 + HEIGHT[p.pkg],
        fall: 8,
      })),
  ];
}

/** The cover into `g`: the heat sink, or the label over the DRAM and the NAND to short of the notch, draped over them. Returns its material. */
export function nvmeCover(g: Group, s: nvmeframe3dTypes.Stick, worn: Worn): threeTypes.MeshStandardMaterial {
  const { look, dies } = worn;
  const cover = new Group(),
    L = stickRect(s, [20.8, 0.6], [54.6, 20.8]);
  g.add(cover);
  if (dies) {
    dies.reveal(L, z1 + 24, (zoom) => {
      fadeTree(cover, 1 - smooth(COVER_BAND[0], COVER_BAND[1], zoom));
    });
  }
  if (look.heatsink) {
    return heatsink(cover, { ...s, zc: z1 + 1.4 * MM }, look);
  }
  const bumps = bumpsUnder(L, worn);
  // (drawn over the mask's decal where it lies on the board)
  const label = mat(0xff_ff_ff, {
    map: labelTex(look),
    roughness: 0.46,
    metalness: 0.15,
    alphaTest: 0.5,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  cover.add(drape(L, z1, bumps, label, 24, lowDetail())); // (ASR3: about 1 mm a quad, some 2,000 triangles, was 24,344; Low: one flat quad over the packages, its whole picture, no part through it)
  return label;
}
