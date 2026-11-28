// The network cards' copper (docs/PC_PARTS.md "Network card"), routed as a real four-layer NIC is: pure geometry in layout units, painted on
// both faces' masks by nic3d.ts and checked by niccopper.test.ts as the TPM's is (every run ends on its own net's copper, runs at 0, 45 or 90
// degrees and bends by 45, every net keeps its clearance off the others, the netlist is realised).
//
// The layers: the component side ('top', the face the parts stand on, north standing, toward the glass), the solder side ('bottom', the back), one
// inner signal layer ('in1': the presence loop) and the inner planes (ground, +3V3, the core rail and the 1.8 V rail), which every via of their
// net reaches. Ground is poured on both faces too.
//
// The PCIe edge (pcie.ts): side B on the component side, side A on the back. The card's receive pairs (side B's PET) run on the component side
// straight to the controller; its transmit pairs (side A's PER) leave the fingers on the back through their AC-coupling capacitors, then to vias
// at the controller. The reference clock, PERST# and the 3.3 V pins are on side A; WAKE# and a third 3.3 V pin on side B; PRSNT1# loops to the
// last PRSNT2# on the inner layer (the slot reads the card's width). The jacks: twelve contacts in two rows (the four pairs and their centre
// taps, each tap to ground through a capacitor on the back), the lights' four pins at the front, the shield's legs and two plastic pegs. The 40G card's two QSFP+ cages
// take the same pin frame, centred under the wider cage (`pinShift`): its netlist stays this copper bus, a stand-in for the four direct attach lanes. Their
// pairs and the lights' lines run east as one bus to the controller's west edge, closing to its pitch by 45-degree jogs; the crystal's two lines
// join it. The SPI flash east of the controller, the regulator with its two inductors and polymer capacitors past it.
import { chipPower, regulator } from './niccupower';
import { edgeFingers, northEdge } from './niccuedge';
import { spiFlash } from './niccuflash';
import { layoutCopper } from './niccuout';
import { newPen } from './niccupen';
import { nicPlan } from './niccuplan';
import { crystalLines, jacks, westEdge } from './niccuport';
import { marksOf, stitchGround } from './niccupour';
import { JACK_X, jackOf, MM } from './niccuspec';
import type { CopperFrame, CopperTab, NicCopper } from './niccutypes';

export { chamfer, clean } from './niccugeom';
export { CAGE, COOLER_FROM, CU, JACK, JACK_X, jackOf, jacksOf, NIC_LANES, PLANES } from './niccuspec';
export type { Face, Layer, NicCopper, Pt, Trace } from './niccutypes';

/**
 * The card's copper on its frame `f` (layout: the PCB's west end and east end, the slot's line, the south edge), its finger tab from `tab.x` for
 * `tab.w` (card3d's `pcieTab`).
 */
export function nicCopper(visual: string, f: CopperFrame, tab: CopperTab): NicCopper {
  // each step draws onto the one sheet, in order: the pour's vias come last and keep off all the rest
  const plan = nicPlan(visual, f, tab),
    pen = newPen();
  northEdge(pen, plan, edgeFingers(pen, plan));
  const west = jacks(pen, plan);
  crystalLines(pen, plan);
  westEdge(pen, plan, west);
  spiFlash(pen, plan);
  const reg = regulator(pen, plan);
  chipPower(pen, plan);
  const marks = marksOf(plan),
    port = jackOf(visual),
    jx1 = (JACK_X + port.d - f.x0) / MM;
  stitchGround(pen, { plan, marks, reg, jx1, jh: port.w / MM });
  return layoutCopper(pen.sheet, { visual, f, tab, plan, marks, reg });
}
