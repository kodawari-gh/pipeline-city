/* oxlint-disable import/max-dependencies -- the root of the 3D board: it assembles every part's model */
// The motherboard in 3D, one model for the case (machine3d.ts), Build my PC and the gallery, built from the tier's layout (`GEO`) and skin. It
// wears the 2D renderer's own drawing: the PCB's face is `buildBoard` baked in tiles as the camera comes in (traces, pours, vias, silkscreen),
// and each socket, chip and regulator part stands up off it with its own drawing on top. The pieces the drawing cannot show are modelled: the
// PCIe slots' grooves and contacts, the memory sockets, the power sockets' cavities, the chipset's sink, the slot hardware, the rear I/O with its
// shield, the solids (capacitors, passives, legs, pins, screws), and the lights a running board shows (power good, the debug code, the RGB strip).
// Built in board space (x east, y north, z up off the board). The parts' builders: `boardModel/`.
import type { Group } from 'three';
import type * as threeTypes from 'three';
import type { Theme } from '@/core/render/theme';
import { BOARD_TIERS } from '../../sim/specs';
import { GEO } from '../layout/layout';
import type * as artset3dTypes from './artset3d';
import type * as boardhw3dTypes from './boardhw3d';
import { boardCtx } from './boardModel/ctx';
import { addFittings, addIo } from './boardModel/fittings';
import { addPcb } from './boardModel/pcb';
import { addRegulators } from './boardModel/regulators';
import { addSmall, socketContacts } from './boardModel/small';
import { addSockets } from './boardModel/sockets';
import { addStatus } from './boardModel/status';
import type * as fans3dTypes from './fans3d';
import type { JackLamps } from './rj45jack3d';
import type * as phychip3dTypes from './phychip3d';

export { rgbStrip } from './boardModel/display';
export { pcieSlot } from './boardModel/slot';

export interface Board3D {
  root: Group;
  /** Each socket's piece by slot id (the CPU socket, the memory sockets, the PCIe slots, the M.2 connectors): the case tags an empty one for picking. */
  sockets: Map<string, threeTypes.Object3D>;
  /** The small parts (the controllers, the crystals, the header bodies, the solids): in the case they stand up only up close (far out the drawing is enough). */
  small: Group;
  /** The lights that follow the board's power: the chipset's and the I/O's glow (the case's accent), the lamps (their own colour). */
  lights: fans3dTypes.Spin[];
  /** The two lights of the rear RJ45 jack, out: the network's (`network/render/jackleds.ts`). Null on a board with no jack. */
  lan: JackLamps | null;
  /** The CPU socket's gold contacts alone (they show only with no CPU on them): a patch that takes the CPU out adds this, one that fits it removes it. */
  contacts: () => Group;
  /** The Ethernet chip (`GEO.phy`; null on a board with none): its package in `small`, its die's face for the live layer and its mould's fade (phychip3d.ts). */
  phy: phychip3dTypes.PhyChip | null;
}

/**
 * The board of this tier, as a running board shows it (its lights lit), its art from `art`. `filled`: the slots with a part in (a memory socket's
 * latches close, the CPU socket's pins hide under the package). `feat`: the rear I/O's ports (the tier's by default).
 */
// oxlint-disable-next-line eslint/max-params -- a positional signature that boardmodel3d.test.ts and machine/board.ts call
export function boardModel(
  art: artset3dTypes.ArtSet,
  T: Theme,
  tier = GEO.tier,
  o: { filled?: ReadonlySet<string>; feat?: boardhw3dTypes.IoFeatures } = {},
): Board3D {
  const c = boardCtx({ art, T, tier, filled: o.filled ?? new Set<string>() });
  addPcb(c);
  const feat = o.feat ?? BOARD_TIERS[tier]?.features ?? { ethernetMbps: 0, usbPorts: 1, displayPorts: 1 },
    shield = addIo(c, feat);
  addSockets(c);
  addFittings(c);
  addRegulators(c);
  const phy = addSmall(c, feat.ethernetMbps);
  addStatus(c);
  return {
    root: c.g,
    sockets: c.sockets,
    small: c.small,
    lights: c.lights,
    lan: shield.lan,
    contacts: () => socketContacts(c),
    phy,
  };
}
