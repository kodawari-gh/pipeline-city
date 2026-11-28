// The controls on the case (casedetail3d.ts): the power button, the status lights and the front ports.
import { Group } from 'three';
import type * as threeTypes from 'three';
import { mat } from '@/core/render/three/materials';
import { tag } from '@/core/render/three/pick';
import type * as commonTypes from './common';
import { miniControls } from './controlMini';
import type * as controlPanelTypes from './controlPanel';
import { topControls } from './controlTop';

const pip = (c: number): threeTypes.MeshStandardMaterial =>
  mat(0x05_06_08, { emissive: c, emissiveIntensity: 0, roughness: 0.3 });

/** The `on` light's colour: the Mini's green lamp, the Micro's white ring, else the case's accent. */
const onTone = (f: commonTypes.Frame): number =>
  ({ oem: 0x5c_ff_9a, matte: 0xe8_f0_ff, gamer: f.acc, show: f.acc })[f.kind];

/**
 * The power button, the status lights and the front ports of each kind. The Mini: a square beige button and two lamps on top of its plastic
 * front, the ports and a reset button on its face. The others carry a top I/O panel by the front edge: the Micro a flush round button in a white
 * light ring, the Mid a hexagonal button in an RGB ring and a light-mode button, the Full tower a machined aluminium knob in a pink ring.
 * The `on` light is the ring (or the Mini's green lamp), `err` a red pip, `disk` the drive light.
 */
export function controls(f: commonTypes.Frame, ex: number, cap: number): controlPanelTypes.Controls {
  const root = new Group(),
    power = tag(new Group(), 'power');
  const on = pip(onTone(f)),
    err = pip(0xff_4a_5a),
    disk = pip(f.kind === 'oem' ? 0xff_b5_47 : 0xe8_f0_ff);
  const c: controlPanelTypes.Controls = { root, power, leds: { on, err, disk }, spins: [] };
  if (f.kind === 'oem') {
    miniControls(c, f, ex);
  } else {
    topControls(c, f, { ex, cap });
  }
  return c;
}
