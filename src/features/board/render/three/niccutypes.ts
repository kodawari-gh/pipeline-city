// The network cards' copper (niccopper.ts): its records, the card's frame it is routed on, and the hand that draws it.
import type * as layoutTypes from '../layout/layout';

export type Pt = readonly [number, number];
export type Face = 'top' | 'bottom';
export type Layer = Face | 'in1';

/** A card's frame (layout: the PCB's west end and east end, the slot's line, the south edge). */
export interface CopperFrame {
  x0: number;
  x1: number;
  y0: number;
  end: number;
}
/** A card's finger tab (layout x: its bracket end and length). */
export interface CopperTab {
  x: number;
  w: number;
}
/** A copper run: its net, layer, width and polyline. */
export interface Trace {
  net: string;
  layer: Layer;
  w: number;
  pts: Pt[];
}
/** A via, through every layer (a plane's net meets its plane). */
interface Via {
  net: string;
  x: number;
  y: number;
}
/** An SMD pad on a face (`edge`: a gold finger of the PCIe edge): its part's pin (`U1.N4`, `C3.2`, `B14`), net, rect and centre. */
export interface Pad {
  id: string;
  net: string;
  face: Face;
  r: layoutTypes.Rect;
  c: Pt;
  edge?: boolean | undefined;
}
/** A plated through hole (a jack's contact, light pin or shield leg): its ring's and its drill's radii, pin 1 square. */
interface Hole {
  id: string;
  net: string;
  x: number;
  y: number;
  ring: number;
  drill: number;
  square?: boolean;
}
/** An unplated hole: a jack's plastic peg, a heatsink's push pin. */
interface Npth {
  x: number;
  y: number;
  r: number;
}
/** A passive on a face: designator, package, kind, centre, turned along y, the nets of its two ends (west or north first). */
export interface Part {
  ref: string;
  pkg: '0402' | '0603';
  kind: 'cap' | 'res';
  face: Face;
  x: number;
  y: number;
  turn: boolean;
  nets: [string, string];
}
/** A polymer capacitor's can: its centre and radius. */
export interface Can {
  ref: string;
  x: number;
  y: number;
  r: number;
}
/** Where the packages sit (layout rects): the controller (a QFN, or a BGA under its sink), the crystal, the flash, the regulator, the inductors. */
export interface NicPlaces {
  chip: layoutTypes.Rect;
  qfn: boolean;
  sink: layoutTypes.Rect | null;
  crystal: layoutTypes.Rect;
  flash: layoutTypes.Rect;
  reg: layoutTypes.Rect;
  inductors: layoutTypes.Rect[];
  cans: Can[];
  label: layoutTypes.Rect;
  serial: layoutTypes.Rect;
}
/** The copper's drawn records, in mm while it is routed and in layout units once done. */
export interface CopperSheet {
  traces: Trace[];
  vias: Via[];
  pads: Pad[];
  holes: Hole[];
  npth: Npth[];
  parts: Part[];
}
export interface NicCopper extends CopperSheet {
  fiducials: Pt[];
  /** The board's outline: the PCB with its finger tab, split by the key. */
  outline: Pt[];
  /** The finger tab (layout x: its bracket end and length), and a key naming this copper (the card, its link width, the tab's place). */
  tab: CopperTab;
  key: string;
  at: NicPlaces;
  /** The link width the copper is routed for (a narrower one where the slot cuts the tab short). */
  lanes: number;
}

/** A signal still to route: its net and where it stands. */
export interface Line {
  net: string;
  x: number;
  y: number;
}
/** A pad's face, centre and size. */
export interface PadSpot {
  face: Face;
  x: number;
  y: number;
  w: number;
  h: number;
}
/** The drawing hand: runs, vias, pads and passives onto one sheet (mm). */
export interface Pen {
  sheet: CopperSheet;
  /** A run, a signal's width on the component side unless said. */
  run: (net: string, pts: Pt[], style?: { w?: number; layer?: Layer }) => void;
  via: (net: string, x: number, y: number) => void;
  /** A pad; returns its centre. */
  pad: (id: string, net: string, spot: PadSpot) => Pt;
  /** A passive and its two pads (west or north first); returns the pads' centres. */
  part: (spec: Omit<Part, 'ref'>) => [Pt, Pt];
  /** The next capacitor's or resistor's designator. */
  nextRef: (kind: Part['kind']) => string;
}
