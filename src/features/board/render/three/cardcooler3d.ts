// The cooler of a GPU or an AI card: a GPU's cooler, display outputs, backplate (with a window past the PCB's end where the end fan blows
// through the fins) and power sockets; an AI card's blower shroud and backplate (card3d.ts).
import type * as threeTypes from 'three';
import * as spec from './cardspec3d';
import type * as cardtypes from './cardtypes3d';
import type * as fans3dTypes from './fans3d';
import { gpuOutputs, gpuSockets } from './gpu3d';
import { gpuBackplate } from './gpuback3d';
import { gpuCooler } from './gpucooler3d';
import { npuBackplate } from './npuback3d';
import { npuCooler } from './npucooler3d';

/** Where a cooler goes, and whether the card's dies stand under its backplate (`lifted`). */
interface CoolerAt {
  fades: threeTypes.Group;
  spins: fans3dTypes.Spin[];
  lifted: boolean;
}

/** The cooler's materials that follow the part's state. */
export function accelCooler(at: CoolerAt, c: cardtypes.CardPlace): threeTypes.MeshStandardMaterial[] {
  const { fades, spins, lifted } = at,
    { kind, visual, f } = c,
    Z = spec.HINGE_Z,
    Zp = Z - spec.PCB_T,
    ct = spec.coolerT(kind, visual),
    back = { visual, f, Z: lifted ? Z + spec.LIFT : Z },
    backT = spec.BACK_T;
  if (kind === 'gpu') {
    const flow = f.xe - f.x1 > 600;
    const skin = gpuCooler(fades, spins, { visual, f, Zp, Z, backT, ct, flow });
    gpuOutputs(fades, f, Zp);
    gpuBackplate(fades, back, { backT, flow });
    return skin;
  }
  const skin = npuCooler(fades, spins, { visual, f, Zp, ct });
  npuBackplate(fades, back, backT);
  return [skin];
}

/** A GPU's 8-pin power sockets on the top edge, on the cooler's side, the mouths toward the glass (standing). None on the other cards. */
export function powerSockets(fades: threeTypes.Group, c: cardtypes.CardPlace): { x: number; y: number; z: number }[] {
  const { kind, visual, f } = c;
  if (kind !== 'gpu') {
    return [];
  }
  const at = { Zp: spec.HINGE_Z - spec.PCB_T, hinge: spec.HINGE_Z, stand: spec.STAND.gpu, pcbT: spec.PCB_T };
  return gpuSockets(fades, { visual, f }, at);
}
