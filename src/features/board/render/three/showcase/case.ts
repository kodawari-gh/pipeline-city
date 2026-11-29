// A case in the showcase (showcase.ts): its body and door, the basement's shroud and cages, the fan hub, the lead coil and the inner strips.
import { Group } from 'three';
import type * as threeTypes from 'three';
import type { Theme } from '@/core/render/theme';
import { CASE_KIND } from '@/features/room/render/shell/casedecor';
import { basementPlan, shroud } from '../basement3d';
import { caseModel, innerStrips } from '../case3d';
import { leadCoil } from '../casetray3d';
import { baseCagePlan, cagePlan, driveCage } from '../drivecage3d';
import { fanHub } from '../fanhub3d';
import { centred, withLayout } from './stand';

/** The case of this tier, or null where there is none. */
export function caseShowcase(tier: number, T: Theme): threeTypes.Object3D | null {
  const kind = CASE_KIND[tier];
  if (!kind) {
    return null;
  }
  return centred(
    withLayout(() => {
      const m = caseModel(kind, T),
        g = new Group(),
        plan = basementPlan();
      // (the side panel hangs in its door's pivot group: added alone it would stand off the body by the pivot's offset)
      g.add(
        m.root,
        m.door,
        shroud(plan, { look: m.shroud, rivet: m.rivet, screw: m.screw }),
        driveCage(cagePlan(), kind),
        driveCage(baseCagePlan(), kind),
        fanHub(),
        leadCoil(),
      );
      for (const s of innerStrips(kind, m).roots) {
        g.add(s);
      }
      return g;
    }, tier),
  );
}
