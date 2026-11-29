// The power supply as a real one (docs/PC_PARTS.md), at the basement's back corner (basement3d.ts `basementPlan`): its rear against the case's
// rear wall, its fan down over the floor's filtered opening. The two small supplies are SFX units (125 x 63.5 x 100 mm), the big ones ATX
// (150 x 86 x 140 mm, layout.ts `PSU_FORM`); an SFX unit in an ATX bay hangs on an adapter plate over the bay's opening. The housing
// (psuhousing3d.ts): a powder-coated steel cover over its base (the seam between them, the cover's screws), the 120 or 92 mm fan behind a wire
// guard on its underside (a passive unit: punched vents on its top and its underside, psufan3d.ts), the rating label on its top, the maker's badge
// on its glass side (psulabel3d.ts), the modular panel on its east end (the 24-pin's 18 + 10 sockets, the CPU and PCIe 8-pins, the SATA and
// peripheral 6-pins, their latches, psupanel3d.ts), and its rear (psurear3d.ts): the honeycomb exhaust, the IEC C14 inlet with its three pins,
// the rocker switch, the case's four screws. The mains cord's C13 plug fits the inlet (psuplug3d.ts).
import { Group } from 'three';
import type * as threeTypes from 'three';
import { PSU_BODY } from './basement3d';
import type * as basement3dTypes from './basement3d';
import { passiveVents, underFan } from './psufan3d';
import { MM, isAtx, psuBox, psuForm } from './psuform3d';
import { cover, prints, psuMats, seam } from './psuhousing3d';
import { modularPanel } from './psupanel3d';
import { rear } from './psurear3d';

export { guardRing } from './psufan3d';
export { PLUG_TAIL, mainsInlet, psuBox, psuForm } from './psuform3d';
export { mainsPlug } from './psuplug3d';

/** What a supply is: its look, whether it has a fan (false for a passive unit) and the watts for the label's and the badge's figures. */
export interface PsuSpec {
  visual?: string | undefined;
  fan?: boolean | undefined;
  watts?: number | undefined;
}

/**
 * The power supply at its place (`psuBox`): the housing, its fan and guard (or its vents), the cover's screws and the seam, the rating label, the
 * maker's badge, the modular panel and the rear.
 */
export function psuUnit(
  p: basement3dTypes.BasementPlan,
  { visual = 'psu-basic', fan = true, watts = 0 }: PsuSpec = {},
): { root: Group; body: threeTypes.MeshStandardMaterial } {
  const g = new Group(),
    u = p.psu,
    b = psuBox(u, visual),
    F = psuForm(visual),
    W = watts || (isAtx(F) ? 1000 : 100);
  g.name = PSU_BODY;
  const M = psuMats();
  // with a fan, the cover stops over the fan's cavity (`underFan` builds the rest)
  const cav = fan ? 13 * MM : 0,
    lw = Math.min(b.w * 0.5, 72 * MM),
    ld = Math.min(b.z1 - b.z0 - 16 * MM, lw * 0.7);
  cover(g, b, { cav, M });
  if (fan) {
    underFan(g, b, { F, M });
  } else {
    passiveVents(g, b, { vx: b.x + 11 * MM + lw, M });
  }
  seam(g, b, M);
  prints(g, b, { visual, watts: W, lw, ld });
  modularPanel(g, b, { F, visual, cav, M });
  rear(g, { u, b }, M);
  return { root: g, body: M.body };
}
