// A frame's reading of the camera for the live views (chips3d.ts): the cards' zoom, and the sight of each network card's die and copper.
import type { LodRect, TierBudget } from '@/core/render/lod/lod';
import type { GpuView } from '@/features/gpu/render/gpuview';
import type { NpuCardView } from '@/features/npu/render/npuview';
import type { TpmView } from '@/features/tpm/render/tpmview';
import type { NicView } from '@/features/network/render/nic/nicview';
import { HINGE_Z } from './card3d';
import type { NicTraceView } from './nictrace';
import type { Face } from './chipface3d';
import { EVERYWHERE, traceSight, viewSight } from './chipsight3d';
import { viewOn } from './chipview3d';
import type * as viewTypes from './chipview3d';

export interface CardViews {
  gpu: GpuView;
  npu: NpuCardView;
  tpm: TpmView;
}

/** The cards, read where they lie once they have swung down: their zoom, the view, and the cards that show their counters. */
export function zoomCards(
  { cam, H }: viewTypes.Eye,
  { gpu, npu, tpm }: CardViews,
  budget: TierBudget,
): { view: LodRect; top: ReturnType<TierBudget['assign']> } {
  const v = viewOn(cam, H, { z: HINGE_Z }),
    view = v.rect ?? EVERYWHERE;
  const top = budget.assign([...gpu.candidates(view), ...npu.candidates(view), ...tpm.candidates(view)]);
  gpu.setZoom(v.zoom);
  npu.setZoom(v.zoom);
  tpm.setZoom(v.zoom);
  return { view, top };
}

/**
 * A network card's die: read in its own frame as the CPU's is (it folds down with its card, and its lid, which hides it, fades over the die view's
 * band). `alphas` gets how much of each shows.
 */
export function sightNics(
  eye: viewTypes.Eye,
  faces: readonly Face[],
  { nic, alphas }: { nic: NicView; alphas: Map<string, number> },
): void {
  alphas.clear();
  for (const f of faces) {
    if (f.kind === 'nic' && f.slot !== undefined) {
      const { alpha, ...sight } = viewSight(eye, f);
      alphas.set(f.slot, alpha);
      nic.setSight(f.slot, sight);
    }
  }
}

/** A network card's copper, read in the frame of its component side. `alphas` gets how much of each shows. */
export function sightTraces(
  eye: viewTypes.Eye,
  faces: readonly Face[],
  { trace, alphas }: { trace: NicTraceView; alphas: Map<string, number> },
): void {
  alphas.clear();
  for (const f of faces) {
    if (f.kind === 'nictrace' && f.slot !== undefined) {
      const { zoom, alpha } = traceSight(eye, f);
      alphas.set(f.slot, alpha);
      trace.setSight(f.slot, { zoom, shown: alpha > 0.01 });
    }
  }
}
