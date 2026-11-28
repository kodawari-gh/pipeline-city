// The PC case in 3D (docs/render/case.md "Four real cases"): the 2D's four cases, each a real box over its side-view outline. Mini a cream OEM
// tower (a solid side with a pressed panel, a vent patch, screws, a label, round feet, a plastic front with bay covers), Micro a matte black
// tower (a tinted window over the upper part, a debossed logo, rubber rails), Mid a gaming case (a cut-corner window in a bezel, a mesh cap on
// the top front corner, slanted vents, one violet strip under the glass, a debossed logo plate, two rubber rails), Full a dark monolith (a
// charcoal box with one smoked glass, a debossed mark, a flat graphite plinth, a hex mesh intake and filter).
// The body (`root`: top, floor, the rear and front walls, the back sheet, feet, controls) stays; the outer side panel (`side`: the sheet, its
// window, trim and lights) hangs in `door`, which machine3d.ts swings open (`doorPose`, casedoor.ts). The working details are in
// casedetail3d.ts, the case's parts in `caseModel/`.
import type * as themeTypes from '@/core/render/theme';
import type * as casedecorTypes from '@/features/room/render/shell/casedecor';
import { foldCaseLooks } from './casekit3d';
import { rivetM, screwM } from './casetray3d';
import { assemble } from './caseModel/assemble';
import { caseCtx } from './caseModel/ctx';
import type * as typesTypes from './caseModel/types';

export { outlinePts, SIDE_T } from './casekit3d';
export { innerStrips, stripLight } from './caseModel/lights';
export { type CaseModel } from './caseModel/types';

/** The case of this kind round the current layout (`CASE`, `CASE_IN`, the tier's window): body, feet, front, side panel, glass and lights. */
export function caseModel(kind: casedecorTypes.CaseKind, T: themeTypes.Theme): typesTypes.CaseModel {
  const c = caseCtx(kind, T);
  const { ctl, glass, strip, screws, door, hit, px } = assemble(c);
  // (the material cap, 3D_STYLE "Asset standard" §2: near-duplicate looks become one; the door is not under `root`, and its own panels must take
  // the same family colours as the body, or the Mini's pressed panel stays cream on a satin metal case)
  foldCaseLooks(c.root);
  foldCaseLooks(door);
  return {
    root: c.root,
    side: c.side,
    door,
    px,
    hit,
    screws,
    glass,
    power: ctl.power,
    leds: ctl.leds,
    spins: c.spins,
    strip,
    rgb: c.L.rgb,
    accent: c.acc,
    inner: c.L.inner,
    shroud: c.L.shroud,
    rivet: rivetM(kind),
    screw: screwM(kind),
  };
}
