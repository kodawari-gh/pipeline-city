// An NVMe stick as a real M.2 2280 (docs/PC_PARTS.md "Storage"), the same in the case, in Build my PC and in the gallery: an 80 x 22 mm board,
// 0.8 mm thick, on a 1.8 mm standoff. Its edge fingers (0.5 mm pitch, top and bottom, the M key cut between them) sit in the socket; the
// regulator's PMIC and inductors stand by them; then the controller (a nickel lid on its substrate, its clock crystal beside it), its DRAM, and
// two NAND packages, each with its decoupling. The notch at the east end is screwed down into the standoff, its gold ring round it. A plain stick
// wears its maker's label draped over the DRAM and the NAND; a premium one wears a black anodised heat sink on a thermal pad instead (fins,
// a raised plateau with a brushed silver insert, skirts that clip it to the board's edges). The underside carries its own mask and the serial sticker.
// The frame is in nvmeframe3d.ts, the board in nvmeboard3d.ts, the packages in nvmechips3d.ts, the passives in nvmepassives3d.ts, the cover in
// nvmecover3d.ts (nvmesink3d.ts, nvmedrape3d.ts), the prints in nvmelabel3d.ts, nvmeinsert3d.ts and nvmesticker3d.ts.
import type * as threeTypes from 'three';
import type * as geometryTypes from '@/core/render/three/geometry';
import { NVME_FINGERS } from '@/features/storage/render/drives';
import type * as chipdie3dTypes from './chipdie3d';
import { nvmeFittings, nvmeMasks, nvmePcb } from './nvmeboard3d';
import { nvmeChips } from './nvmechips3d';
import { nvmeCover } from './nvmecover3d';
import { stickParts } from './nvmeframe3d';
import type * as nvmeframe3dTypes from './nvmeframe3d';
import { nvmePassives } from './nvmepassives3d';

/** A spec's look: the top tier draws 11 W under load, past what a bare label sheds, so it wears the heat sink. */
export const nvmeLook = (s: { name: string; tier: number; capacityBytes: number }): nvmeframe3dTypes.NvmeLook => ({
  name: s.name,
  capacityBytes: s.capacityBytes,
  heatsink: s.tier >= 3,
});

/**
 * The stick over its body `b` (the PCB east of the fingers: `driveBody`), into `g`. Returns the material the machine lights with the
 * drive's state (the label, or the heat sink). `look.dies`: the label (or the heat sink) fades as the camera comes in and then each package's cap, and the dies show: the controller with its cores and
 * channels, the DRAM cache, the two NAND packages of four dies each (`chipdie3d.ts`).
 */
export function nvmeStick(
  g: threeTypes.Group,
  b: geometryTypes.RectLike,
  look: nvmeframe3dTypes.NvmeLook & { dies?: chipdie3dTypes.DieHost },
): threeTypes.MeshStandardMaterial {
  const s = { X0: b.x - NVME_FINGERS, X1: b.x + b.w, Y0: b.y, Y1: b.y + b.h };
  const chips = stickParts(s),
    { heatsink, dies } = look;
  nvmePcb(g, s);
  nvmeChips(g, chips, { heatsink, dies });
  const parts = nvmePassives(g, s);
  nvmeMasks(g, s, chips);
  nvmeFittings(g, s, look);
  return nvmeCover(g, s, { look, chips, parts, dies });
}
