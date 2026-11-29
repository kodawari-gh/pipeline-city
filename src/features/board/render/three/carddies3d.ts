// A GPU's or an AI card's two dies on the PCB's face, under the backplate, and their lit copper (card3d.ts).
import { Group } from 'three';
import type * as threeTypes from 'three';
import { cardOrigin } from '@/core/render/accelart';
import { DEVICE_LOD } from '@/core/render/lod/lod';
import { gpuPlan, moveRect } from '@/features/gpu/render/gpulayout';
import { npuGeo } from '@/features/npu/render/npulayout';
import { accelParts } from './accelparts3d';
import type * as accelparts3dTypes from './accelparts3d';
import * as spec from './cardspec3d';
import type * as cardtypes from './cardtypes3d';
import { gpuDie } from './gpukit3d';
import { npuPlan as npuShroud } from './npu3d';

const MASKS = {
  gpu: { mask: '#0e1320', trace: '#1a2237' },
  npu: { mask: '#101118', trace: '#1c1d28' },
};

/** What the dies add to the card. */
interface Dies {
  dies: cardtypes.CardDie[];
  lids: threeTypes.Object3D[];
  copper: cardtypes.Card3D['copper'];
}

/** The card's dies as `accelParts` builds them. */
function build(parts: Group, c: cardtypes.CardPlace, accel: cardtypes.AccelFloor): accelparts3dTypes.AccelOut {
  const { visual, slot, f, tab } = c,
    { x0, x1, y0, south } = f,
    kind = c.kind === 'gpu' ? 'gpu' : 'npu';
  const o = cardOrigin(slot, visual),
    geo = kind === 'gpu' ? gpuPlan(visual) : npuGeo(visual);
  const plans = { core: moveRect(geo.core, o), mem: moveRect(geo.memory, o) };
  const at = kind === 'gpu' ? gpuDie(f) : npuShroud(f).die;
  return accelParts(
    parts,
    {
      visual,
      at,
      x0,
      x1,
      plans,
      floor: (part) => accel(part, plans[part]),
      slot,
      tab: { x: tab.x, w: tab.w },
      y0,
      board: { x: x0, y: y0, w: x1 - x0, h: south - y0 },
      mask: MASKS[kind],
    },
    spec.HINGE_Z,
  );
}

export function accelDies(parts: Group, c: cardtypes.CardPlace, accel: cardtypes.AccelFloor): Dies {
  const made = build(parts, c, accel),
    Z = spec.HINGE_Z,
    { fade } = DEVICE_LOD[c.kind];
  // the lit copper's frame: in the packages' group, shifted so the lanes' drawing (the card's band of the shared one) lands on the card
  const tr = new Group();
  tr.position.x = -made.lanes.off;
  made.top.add(tr);
  const copper: cardtypes.Card3D['copper'] = {
    root: tr,
    z: Z + spec.TRACE_LIFT,
    lanes: made.lanes,
    band: [fade[0] + 0.04, fade[1]],
  };
  const dies: cardtypes.CardDie[] = [],
    lids: threeTypes.Object3D[] = [];
  for (const d of made.dies) {
    if (!d.chip.die) {
      continue;
    }
    dies.push({
      part: d.part,
      root: d.chip.die.root,
      z: d.chip.die.z,
      rect: d.plan,
      stand: spec.standIn(c.slot, d.rect, Z + d.chip.dieTop),
      zTop: Z + d.chip.dieTop,
      scale: d.chip.scale,
      lod: d.chip.lod,
    });
    lids.push(d.chip.lid);
  }
  return { dies, lids, copper };
}
