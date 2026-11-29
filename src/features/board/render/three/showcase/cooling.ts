// The cooling parts in the showcase (showcase.ts): coolers, fans, radiators and heat sinks.
import { Group } from 'three';
import type * as threeTypes from 'three';
import { must } from '@/core/render/must';
import type { Theme } from '@/core/render/theme';
import type * as specsTypes from '@/features/board/sim/specs';
import { kitFit, radiatorGrade } from '../../cooler';
import { fanLen } from '../../layout/layout';
import { coolerModel, radiatorModel } from '../cooler3d';
import { fanDepth, fanPart } from '../fans3d';
import { sinkBody } from '../sink3d';
import { centred, upright, withLayout } from './stand';

export function coolerShowcase(visual: string): threeTypes.Object3D {
  return upright(withLayout(() => coolerModel(visual).root));
}

/** (faces the viewer; 25 mm deep, the 40 mm fan 10 mm) */
export function fanShowcase(spec: specsTypes.FanSpec): threeTypes.Object3D {
  return centred(fanPart(spec, fanLen(spec.size), { depth: fanDepth(spec.size) }).root);
}

/** The radiator the game fits on the Full tower's top: as long as its fan mounts there, no fans fitted. */
export function radiatorShowcase(visual: string): threeTypes.Object3D {
  const grade = radiatorGrade(visual);
  return centred(
    withLayout(() => {
      const kit = must(kitFit(grade), 'radiator fit');
      return radiatorModel(kit.fit, grade, kit.ids).root;
    }),
  );
}

/** A heat sink, bare: a fan on it is a part of its own. */
export function sinkShowcase(kind: 'vrm-sink' | 'ram-sink', visual: string, T: Theme): threeTypes.Object3D {
  return upright(
    withLayout(() => {
      const g = new Group();
      sinkBody(g, T, { kind, visual });
      return g;
    }),
  );
}
