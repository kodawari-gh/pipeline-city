/* oxlint-disable import/no-mutable-exports -- live bindings: `placePsu` reassigns them on each layout tier */
// The power supply in the basement, its cable sockets and its place on the rear wall (live bindings: reassigned by `placePsu`).

import * as boardlayout from './boardlayout';
import * as base from './base';

type Rect = base.Rect;

// ---- PSU (below the board, full width plus the cable gutter) ----
export let GUTTER_X = 3400;
export let PSU: Rect = { x: boardlayout.BD_X, y: 2750, w: 7400, h: 1100 };
/** Fan grill centre and radius on the PSU face. */
export let PSU_FAN: { x: number; y: number; r: number } = { x: -2450, y: 3300, r: 430 };
/** Label plate (model, capacity). */
export let PSU_LABEL: Rect = { x: -80, y: 2900, w: 1050, h: 800 };
/** Live readout panel: load gauge, temperature, fan. */
export let PSU_PANEL: Rect = { x: 1120, y: 2890, w: 2200, h: 820 };
/** The PSU unit itself (fan, label, output sockets) at the east end of the strip; the shroud with the readout fills the rest. */
export let PSU_UNIT: Rect = { x: 1500, y: 2750, w: 2500, h: 1100 };
export let VENTS: Rect = { x: -1750, y: 2880, w: 1500, h: 840 };
/** Output sockets along the PSU's top edge, by cable (x of the socket centre). Inner-to-outer order avoids cable crossings. */
export let PSU_PORTS: { pcie: number[]; atx: number; cpu: number } = {
  pcie: [3510, 3600, 3690, 3780],
  atx: 3920,
  cpu: 4070,
};
/** The PSU's four PCIe sockets are this far apart; the PSU draws as many as its spec has leads (`PsuSpec.pcieLeads`). */
const PCIE_PORT_PITCH = 90;
export let PORT_Y: number = PSU.y;
/** The heights (world y) of the ties round the PSU leads where they climb the gutter together: they line up across the leads, and the cable duct's clips sit under them. */
export const gutterTieYs = (): number[] => [PORT_Y - 760, PORT_Y - 1640, PORT_Y - 2520];
/**
 * The power supplies' real sizes (23 units a mm): `d` along the case (from the rear wall), `h` tall, `w` across the case. The two small supplies
 * are SFX units (125 x 63.5 x 100 mm), the big ones ATX (150 x 86 x 140 mm). The Mini's and the Micro's boards take only the small ones.
 */
export const PSU_FORM = { sfx: { d: 2300, h: 1460, w: 2875 }, atx: { d: 3220, h: 1978, w: 3450 } } as const;
export type PsuForm = (typeof PSU_FORM)['sfx' | 'atx'];
/** Each case's supply bay: SFX in the Mini and the Micro, ATX in the Mid and the Full (an SFX unit fits it on an adapter plate). */
export const caseForm = (caseTier: number): PsuForm => (caseTier >= 2 ? PSU_FORM.atx : PSU_FORM.sfx);

/** The PC's mains inlet on the rear wall, at the PSU's end (mouth facing west; `y` follows the PSU, so the case tier). */
export let PC_POWER: { x: number; y: number } = { x: boardlayout.IO_X, y: 2550 };
/** The PSU's own exhaust fan in the rear wall, seen edge-on, at the PSU compartment: the Micro, Mid and Full carry one (the Mini does not), the mains inlet sits below it. */
export let PSU_REAR_FAN: Rect | null = null;

/** The unit at the east end under the cable sockets; the shroud (readout panel at its west end, then the vents) fills the rest. */
function placeShroud(psuEast: number): void {
  PSU_UNIT = { x: psuEast - 2500, y: PSU.y, w: 2500, h: PSU.h };
  PSU_FAN = { x: PSU_UNIT.x + 640, y: PSU.y + 550, r: 430 };
  PSU_LABEL = { x: PSU_UNIT.x + 1330, y: PSU.y + 190, w: 1000, h: 790 };
  PSU_PANEL = { x: PSU.x + 170, y: PSU.y + 140, w: 2200, h: 820 };
  VENTS = {
    x: PSU_PANEL.x + PSU_PANEL.w + 150,
    y: PSU.y + 130,
    w: Math.max(0, PSU_UNIT.x - 70 - 150 - (PSU_PANEL.x + PSU_PANEL.w + 150)),
    h: 840,
  };
}

/** The PSU follows the board: its shroud runs under the board and the cable gutter. */
export function placePsu({ cg, east, south }: base.TierFrame): void {
  GUTTER_X = east;
  // four PCIe sockets (90 apart, innermost first), then the 24-pin and the 8-pin; the gutter is wide enough for all six cables
  PSU_PORTS = { pcie: [0, 1, 2, 3].map((k) => east + 110 + k * PCIE_PORT_PITCH), atx: east + 540, cpu: east + 690 };
  const psuEast = east + 600 + base.GUTTER_EXTRA,
    psuW = psuEast - boardlayout.BD_X;
  PSU = { x: boardlayout.BD_X, y: south + 250, w: psuW, h: 1100 };
  PORT_Y = PSU.y;
  PSU_REAR_FAN = cg.tier >= 1 ? { x: boardlayout.IO_X + 14, y: PSU.y + 40, w: base.WALL_T - 28, h: 700 } : null;
  // (the inlet at the middle of the supply's rear: its bay stands on the 3 mm rubber strips, basement3d's `PSU_FEET`, on the basement's floor 150 over the case's bottom)
  PC_POWER = { x: boardlayout.IO_X, y: south + 1530 + (base.BASE_GROW[cg.tier] ?? 0) - caseForm(cg.tier).h / 2 };
  placeShroud(psuEast);
}
