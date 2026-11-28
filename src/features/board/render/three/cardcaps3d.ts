// The AC-coupling capacitors of a GPU's or an AI card's transmit lanes (cardpcb3d.ts).
import { Group } from 'three';
import { must } from '@/core/render/must';
import { PCIE_RAILS } from '../layout/layout';
import * as spec from './cardspec3d';
import type * as cardtypes from './cardtypes3d';
import { passives } from './pcbkit3d';
import type * as pcbkit3dTypes from './pcbkit3d';
import { pinAt, txPin } from './pcie';

/** A pair of capacitors per transmit lane on the component side by the fingers. */
export function transmitCaps({ slot, lanes, tab, f }: cardtypes.CardPlace): Group {
  const rail = must(PCIE_RAILS[slot], 'the rail of the slot'),
    under = new Group(),
    caps: pcbkit3dTypes.Passive[] = [];
  under.rotation.x = Math.PI;
  for (let k = 0; k < lanes; k++) {
    for (const s of [0, 1]) {
      const at = pinAt(txPin(k) + s);
      if (at < tab.w) {
        caps.push({ x: rail.x + 20 + at, y: -(f.y0 + 1.8 * spec.MM), pkg: '0402', kind: 'cap', turn: true });
      }
    }
  }
  passives(under, caps, -(spec.HINGE_Z - spec.PCB_T));
  return under;
}
