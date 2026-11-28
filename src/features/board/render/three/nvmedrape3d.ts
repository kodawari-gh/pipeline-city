// The plain NVMe stick's label (see the header of nvme3d.ts), draped over the packages and the passives under it.
import type * as threeTypes from 'three';
import { lowDetail } from '@/core/render/three/detail';
import type * as geometryTypes from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { MM } from './pcbkit3d';
import type * as pcbkit3dTypes from './pcbkit3d';
import { drape } from './pcbshape3d';
import type * as pcbshape3dTypes from './pcbshape3d';
import { NVME_Z } from './nvmeframe3d';
import type * as nvmeframe3dTypes from './nvmeframe3d';
import { labelTex } from './nvmelabel3d';

const z1 = NVME_Z.top;
/** A passive's height, by its package. */
const HEIGHT: Record<pcbkit3dTypes.Passive['pkg'], number> = {
  '0201': 7,
  '0402': 11.5,
  '0603': 18,
  '0805': 23,
  '1206': 28,
};

/** What the label lies on and wears: the stick's look, its packages and passives. */
export interface Labelled {
  look: nvmeframe3dTypes.NvmeLook;
  chips: nvmeframe3dTypes.StickParts;
  parts: pcbkit3dTypes.Passive[];
}

/** What stands under the label: the DRAM, the NAND and the passives in its reach. */
function bumpsUnder(L: geometryTypes.RectLike, { chips, parts }: Labelled): pcbshape3dTypes.Bump[] {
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

/** The label over `L` into `cover`. Returns its material. */
export function drapedLabel(
  cover: threeTypes.Group,
  L: geometryTypes.RectLike,
  worn: Labelled,
): threeTypes.MeshStandardMaterial {
  const bumps = bumpsUnder(L, worn);
  // (drawn over the mask's decal where it lies on the board)
  const label = mat(0xff_ff_ff, {
    map: labelTex(worn.look),
    roughness: 0.46,
    metalness: 0.15,
    alphaTest: 0.5,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  cover.add(drape({ r: L, base: z1, bumps, step: 24, flat: lowDetail() }, label)); // (ASR3: about 1 mm a quad, some 2,000 triangles, was 24,344; Low: one flat quad over the packages, its whole picture, no part through it)
  return label;
}
