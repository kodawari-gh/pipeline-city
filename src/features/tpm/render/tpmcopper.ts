// The TPM module's copper (docs/PC_PARTS.md "TPM"), routed as a real two-layer LPC module is: pure geometry in board space, painted on the
// mask by the 3D model (board/render/three/tpm3d.ts) and checked by tpmcopper.test.ts as the motherboard's lanes are (docs/render/board.md
// "Routing"): every run starts and ends on its own net's copper, runs at 0, 45 or 90 degrees and bends by 45, and keeps its clearance off every
// other net, so the copper realises the netlist (`tpmnets.ts`).
//
// The chip lies turned half round, as on the real modules: pin 1 at the north-east, so its LPC row (pins 15 to 28) faces the header and each bus
// line drops straight to its contact or down a lane between the near row's pads to the far row. The rails and the strap pins come off the north
// row and run under the body: VDD by a strap between pins 10 and 19 and a trunk west past the caps to contact 1; PP and GPIO east to their
// resistors and the LED; VSB down a via and along the underside to contact 14. Ground is a pour on both faces, stitched by vias.
import type { Rect } from '../../board/render/layout/layout';
import { must } from '../../board/render/layout/geoBase';
import * as tpmlayout from './tpmlayout';
import { TPM_HEADER, pinNet } from './tpmnets';
import * as passives from './tpmpassives';
import * as routes from './tpmroutes';
import type { Pt } from './tpmtrace';

export { CU, TPM_HEADER, TPM_PINS, pinNet } from './tpmnets';
export type { Layer } from './tpmroutes';
export type { Pt } from './tpmtrace';

/** A through-hole pad: one of the connector's contacts, by its number. */
interface Hole {
  pin: number;
  net: string;
  x: number;
  y: number;
}
export interface TpmCopper {
  traces: routes.Trace[];
  vias: routes.Via[];
  pads: passives.Pad[];
  holes: Hole[];
  parts: passives.Part[];
  fiducials: Pt[];
}

/** A leg's land: its width, length, and how far out of the body it starts. */
const LEG_PAD = { w: 9, h: 15, gap: 7 } as const;

/** Where pin `p` of the chip turned half round lies: 1 to 14 west along the north row from its east end, 15 to 28 east along the south row. */
function legAt(chip: Rect): (p: number) => Pt {
  const n = tpmlayout.TSSOP28.legs,
    legX = (k: number) => chip.x + chip.w / 2 + (k - (n - 1) / 2) * tpmlayout.TSSOP28.pitch,
    yN = chip.y - LEG_PAD.gap - LEG_PAD.h / 2,
    yS = chip.y + chip.h + LEG_PAD.gap + LEG_PAD.h / 2;
  return (p) => (p <= 14 ? [legX(14 - p), yN] : [legX(p - 15), yS]);
}

/** The lands of the chip's 28 legs. */
function legPads(leg: (p: number) => Pt): passives.Pad[] {
  return Array.from({ length: 28 }, (_, i) => {
    const p = i + 1,
      [x, y] = leg(p);
    return {
      id: `U1.${p}`,
      net: pinNet(p),
      r: { x: x - LEG_PAD.w / 2, y: y - LEG_PAD.h / 2, w: LEG_PAD.w, h: LEG_PAD.h },
      c: [x, y],
    };
  });
}

/** The module's copper on the header whose rectangle is `hdr` (board space; `headerRect` of the TPM header). */
export function tpmCopper(geo: tpmlayout.TpmGeo, hdr: Rect): TpmCopper {
  const { pcb, chip } = geo,
    at = (x: number, y: number): Pt => [pcb.x + x, pcb.y + y],
    leg = legAt(chip),
    pin = (p: number): Pt => [hdr.x + 36 + 52 * Math.floor((p - 1) / 2), hdr.y + 36 + 52 * ((p - 1) % 2)],
    yPP = pcb.y + 90,
    yGPIO = pcb.y + 70;
  const parts = passives.tpmPassives(geo, { p1: pin(1), p14: pin(14), yPP, yGPIO }),
    pads = [...legPads(leg), ...passives.passivePads(parts)],
    pc = (id: string): Pt =>
      must(
        pads.find((q) => q.id === id),
        `pad ${id}`,
      ).c;

  const board: routes.Board = { pcb, leg, pin, pc, traces: [], vias: [] };
  routes.routeBus(board, chip.y + chip.h + LEG_PAD.gap + LEG_PAD.h + 2);
  routes.routeRail(board, pcb.y + 95);
  routes.routeStraps(board, { yPP, yGPIO });
  routes.routeStandby(board);

  // the pours' stitching vias, and two fiducials for the pick-and-place
  for (const [x, y] of [
    [20, 60],
    [20, 104],
    [404, 165],
    [290, 280],
    [350, 280],
  ] as const) {
    routes.via(board, 'GND', at(x, y));
  }
  const holes: Hole[] = Object.entries(TPM_HEADER).map(([k, net]) => {
    const p = Number(k),
      [x, y] = pin(p);
    return { pin: p, net, x, y };
  });
  const { traces, vias } = board;
  return { traces, vias, pads, holes, parts, fiducials: [at(400, 22), at(20, 280)] };
}
