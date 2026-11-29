// The NVMe stick's packages (see the header of nvme3d.ts), with their dies under their caps when a die host asks for them.
import type { Group } from 'three';
import { ramDieArt, ramDiePlan, RAM_DIE } from '@/features/memory/render/ramdie';
import { CTRL_DIE, NAND_DIE, ctrlDieArt, nandDieArt } from '@/features/storage/render/diskdie';
import { dieInPackage } from './chipdie3d';
import type * as chipdie3dTypes from './chipdie3d';
import { MM, crystal, inductor, pkg } from './pcbkit3d';
import { NVME_Z } from './nvmeframe3d';
import type * as nvmeframe3dTypes from './nvmeframe3d';

const z1 = NVME_Z.top;

/** The packages hold their dies under their caps: the controller's (a lidded package), the DRAM cache's (a DRAM die turned to lie along its package) and the NAND's (four dies in each). */
function withDies(
  g: Group,
  p: nvmeframe3dTypes.StickParts,
  { dies, marks }: { dies: chipdie3dTypes.DieHost; marks: string[] },
): void {
  const ctrlBake = dies.art.baker(() => ctrlDieArt(dies.T, 'ssd-nvme')),
    nandBake = dies.art.baker(() => nandDieArt(dies.T, 4, 'ssd-nvme')),
    dramBake = dies.art.baker(() => ramDieArt(dies.T, ramDiePlan({ banks: 8, bankGroups: 2 })));
  const ctrlFace = { ...CTRL_DIE, bake: ctrlBake },
    dramFace = { ...RAM_DIE, bake: dramBake, turn: true };
  dieInPackage(g, dies, { r: p.ctrl, z: z1, h: 1.4 * MM, marks, look: { lid: true }, face: ctrlFace });
  crystal(g, p.xtal, { z: z1, h: 0.55 * MM });
  dieInPackage(g, dies, { r: p.dram, z: z1, h: MM, marks: [], look: {}, face: dramFace });
  for (const r of p.nand) {
    const face = { ...NAND_DIE, bake: nandBake };
    dieInPackage(g, dies, { r, z: z1, h: 1.25 * MM, marks: [], look: {}, face });
  }
}

/** The packages sealed. */
function sealed(g: Group, p: nvmeframe3dTypes.StickParts, marks: string[]): void {
  pkg(g, p.ctrl, { z: z1, h: 1.4 * MM, lines: marks, lid: true });
  crystal(g, p.xtal, { z: z1, h: 0.55 * MM });
  pkg(g, p.dram, { z: z1, h: MM, lines: [] });
  for (const r of p.nand) {
    pkg(g, r, { z: z1, h: 1.25 * MM, lines: [] });
  }
}

/** The regulator's PMIC and inductors, the controller, its crystal, the DRAM and the NAND. A covered package (a label or a heat sink over it) keeps its marking to itself. */
export function nvmeChips(
  g: Group,
  p: nvmeframe3dTypes.StickParts,
  { heatsink, dies }: { heatsink: boolean; dies: chipdie3dTypes.DieHost | undefined },
): void {
  pkg(g, p.pmic, { z: z1, h: 0.75 * MM, lines: ['P9M', '21A'] });
  const values = ['1R0', 'R47', 'R68', '1R0'];
  for (const [i, r] of p.ind.entries()) {
    inductor(g, r, { z: z1, h: MM, value: values[i] });
  }
  const marks = heatsink ? [] : ['PC5016-E4', '2304 TW', 'B47Q2.1'];
  if (dies) {
    withDies(g, p, { dies, marks });
  } else {
    sealed(g, p, marks);
  }
}
