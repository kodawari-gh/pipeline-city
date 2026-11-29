// An AI card's own parts as real ones (docs/PC_PARTS.md), built in card3d's lying pose (gpu3d.ts's frame: x along the card from its bracket,
// layout y from the slot's line `y0` to the top edge `end`, z up off the PCB's face `Z`, the cooler under its underside `Zp`). A blower card, as an
// inference card or a workstation card is: a closed shroud with one intake near the far end, its raised plateau with the name and the intake's
// bezel (npushroud3d.ts); under it the centrifugal fan (npufan3d.ts) in its scroll, which widens round the impeller to an outlet toward the
// bracket; the vapour chamber's fin block over the die between the fan and the bracket (npucooler3d.ts); the air goes out through the bracket's
// honeycomb. Over the PCB's face, a brushed backplate with the die's cut-out (its capacitor array and X bracket) and vents over the power stage
// (npuback3d.ts, with the bracket). The top edge carries the name and the violet line. Here: the finish and where the shroud's parts sit.
import type * as gpu3dTypes from './gpu3d';
import { COOLER_FROM } from './niccopper';
import { MM } from './pcbkit3d';

/** Each AI card's finish: the shroud, its raised plateau (brushed), the intake's bezel, the backplate. */
interface NpuLook {
  shroud: number;
  plateau: number;
  bezel: number;
  back: number;
}
const FIRST: NpuLook = { shroud: 0x1b_1d_22, plateau: 0x3a_3f_48, bezel: 0x73_7a_85, back: 0x1d_20_27 };
const LOOK: Record<string, NpuLook> = {
  'npu-1': FIRST,
  'npu-2': { shroud: 0x2a_2e_36, plateau: 0x4a_50_5a, bezel: 0xb4_bc_c6, back: 0x35_3b_45 },
};
export const npuLook = (visual: string): NpuLook => LOOK[visual] ?? FIRST;

/** The shroud's layers (mm in layout units): the plateau's rise over the face plate, the plate's thickness, the walls'. */
export const RISE = 1.2 * MM,
  PLATE = 2 * MM,
  WALL = 1.6 * MM,
  SCROLL = 1.2 * MM;

/**
 * Where the shroud's parts sit on a card: the shroud's face (`xa..xb`, `ya..yb`), the blower's centre and impeller radius, the intake's radius,
 * the scroll's radius at a turn `a` (layout angle: 0 toward the far end, pi/2 toward the top edge) from its tongue `a0` to its end `a1`, the fin
 * block's span, and the die under the block's middle.
 */
export function npuPlan(f: gpu3dTypes.CardFrame): NpuPlan {
  // (the shroud starts east of the jacks of a NIC in the slot south of it, which stand toward it: `COOLER_FROM`)
  const xa = f.x0 + COOLER_FROM,
    xb = f.xe,
    ya = f.y0 + 110,
    yb = f.end - 8,
    cy = (ya + yb) / 2,
    half = (yb - ya) / 2 - WALL;
  // a 65 mm impeller, or as large as the card's height leaves room for its scroll
  const r = Math.min(32.5 * MM, half / 1.34),
    R0 = r * 1.06,
    R1 = Math.min(r * 1.34, half - 0.6 * MM),
    a0 = Math.PI + 0.35,
    a1 = Math.PI * 2.5 + 0.25;
  const Rs = (a: number) => R0 + (R1 - R0) * Math.min(1, Math.max(0, (a - a0) / (a1 - a0)));
  // the blower as near the far end as its scroll's widest reach lets it
  let reach = 0;
  for (let k = 0; k <= 96; k++) {
    const a = a0 + ((a1 - a0) * k) / 96;
    reach = Math.max(reach, Math.cos(a) * (Rs(a) + SCROLL));
  }
  const fx = xb - WALL - 0.4 * MM - reach,
    rIn = r * 0.8;
  const fins = { x0: xa + 1.2 * MM, x1: fx - R0 - 1.5 * MM, y0: ya + WALL + 0.4 * MM, y1: yb - WALL - 0.4 * MM };
  return { xa, xb, ya, yb, cy, r, R0, R1, a0, a1, Rs, fx, rIn, fins, die: { x: (fins.x0 + fins.x1) / 2, y: cy } };
}

export interface NpuPlan {
  xa: number;
  xb: number;
  ya: number;
  yb: number;
  cy: number;
  r: number;
  R0: number;
  R1: number;
  a0: number;
  a1: number;
  Rs: (a: number) => number;
  fx: number;
  rIn: number;
  fins: { x0: number; x1: number; y0: number; y1: number };
  die: { x: number; y: number };
}
