// The cover over the NVMe stick's packages (see the header of nvme3d.ts): a heat sink (nvmesink3d.ts) or a draped label, which fades first.
import { Group } from 'three';
import type * as threeTypes from 'three';
import { smooth } from '@/core/render/lod/lod';
import { fadeTree } from '@/core/render/three/artlod';
import { COVER_BAND } from './chipdie3d';
import type * as chipdie3dTypes from './chipdie3d';
import { drapedLabel } from './nvmedrape3d';
import type * as nvmedrape3dTypes from './nvmedrape3d';
import { MM } from './pcbkit3d';
import { NVME_Z, stickRect } from './nvmeframe3d';
import type * as nvmeframe3dTypes from './nvmeframe3d';
import { heatsink } from './nvmesink3d';

const z1 = NVME_Z.top;

/** What the stick wears: its look, its packages and passives, the die host that fades the cover. */
interface Worn extends nvmedrape3dTypes.Labelled {
  dies: chipdie3dTypes.DieHost | undefined;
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
  return drapedLabel(cover, L, worn);
}
