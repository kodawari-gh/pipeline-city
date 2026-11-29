// The expansion cards' shapes: what a card is built from and what its builder hands back (card3d.ts).
import type * as threeTypes from 'three';
import type * as geometryTypes from '@/core/render/three/geometry';
import type * as accelparts3dTypes from './accelparts3d';
import type * as fans3dTypes from './fans3d';
import type * as nicchip3dTypes from './nicchip3d';
import type * as nicflowTypes from './nicflow';
import type * as rj45jack3dTypes from './rj45jack3d';
import type * as routerboard3dTypes from './routerboard3d';

export type CardKind = 'gpu' | 'npu' | 'nic';

/** A card and the PCIe slot it stands in. */
export interface CardSlot {
  kind: CardKind;
  visual: string;
  slot: number;
}

/** The card's 2D geometry as it is built: its PCB's west end and length (the 2D card's), its cooler's east end, the slot line, its 2D rect's north and south edges (a NIC's: its flat strip). */
export interface CardOutline {
  x0: number;
  x1: number;
  xe: number;
  y0: number;
  top: number;
  south: number;
  end: number;
  r: geometryTypes.RectLike;
}

/** A card being built: its outline, its transmit lanes and its gold finger tab. */
export interface CardPlace extends CardSlot {
  f: CardOutline;
  lanes: number;
  tab: { x: number; w: number };
}

/** Puts the 2D art on the plane z over the 2D rect, under `parent`. */
export type CardFace = (parent: threeTypes.Group, r: geometryTypes.RectLike, z: number) => threeTypes.Object3D;

/** The floorplan under the lid of a GPU's or an AI card's die. */
export type AccelFloor = (part: accelparts3dTypes.AccelPart, plan: geometryTypes.RectLike) => nicchip3dTypes.DieFloor;

/** What a card has besides its kind: a NIC's slot id and die floorplan, a GPU's or an AI card's dies. */
export interface CardOptions {
  id?: string;
  floor?: nicchip3dTypes.DieFloor;
  accel?: AccelFloor;
}

/** One die of a GPU or an AI card on its card: see `Card3D.dies`. */
export interface CardDie {
  part: accelparts3dTypes.AccelPart;
  root: threeTypes.Object3D;
  z: number;
  rect: geometryTypes.RectLike;
  stand: routerboard3dTypes.Lying;
  zTop: number;
  scale: number;
  lod: (zoom: number) => void;
}

export interface Card3D {
  root: threeTypes.Group;
  spins: fans3dTypes.Spin[];
  /** A network card's jack lights (the jack the cable goes into), out: the network's (`network/render/jackleds.ts`). Null on any other card. */
  lan: rj45jack3dTypes.JackLamps | null;
  /** The materials that follow the part's state (`PartSkin`). */
  skin: threeTypes.MeshStandardMaterial[];
  /** The card's face as it stands (`standIn`: a NIC's strip, a GPU's or an AI card's 2D rect from the slot's line down): the zoom is read over it (its point nearest the view's centre), and what the zoom seen there does (`pose`: the cooler fades, the art shows). */
  face: routerboard3dTypes.Lying;
  pose: (zoom: number) => void;
  /** What `pose` fades: the cooler and the backplate (`fadeTree`). */
  fades: threeTypes.Group;
  /** A NIC's insides, once its detail shows: the parts the player can point at (their ids, and where each stands on the standing card: `standIn`), its controller's die (the
   * live layer's frame and depth, its plan's rectangle in that frame, where it stands, the depth of its top in the card's own flat frame, the layout units to a plan unit) and what fades off the die
   * (the lid, a sink on it). Empty and null on the other cards. */
  bodies: { id: string; lie: routerboard3dTypes.Lying }[];
  die: {
    root: threeTypes.Object3D;
    z: number;
    rect: geometryTypes.RectLike;
    stand: routerboard3dTypes.Lying;
    zTop: number;
    scale: number;
  } | null;
  /** A NIC's lit copper (`Chips3D.traces`): the frame the lanes' drawing is in (the card's component side, a band of the drawing for its slot), the depth just over the mask's face in it, and the lanes
   * (`nicflow.ts`). Null on the other cards. */
  copper: {
    root: threeTypes.Object3D;
    z: number;
    lanes: nicflowTypes.NicLanes;
    /** The zoom band the lit copper fades in over (a GPU's and an AI card's: with their dies; a NIC's: `DEVICE_LOD.nic.parts`). */ band?: readonly [
      number,
      number,
    ];
  } | null;
  lids: threeTypes.Object3D[];
  /** A GPU's or an AI card's two dies (`accelparts3d.ts`): the main die's and the card memory's, each with the live layer's frame and depth, its plan's rectangle in that frame (board space), where it stands, the depth of its top in the card's flat frame, the layout units to a plan unit and its lid's fade. Empty on the other cards. */
  dies: CardDie[];
  /** A NIC's parts as one group: far away they draw as stand-ins (an anchor of the machine's level of detail), so three cards cost a few draws, not each part. Null on the other cards. */
  parts: threeTypes.Object3D | null;
  /** How far a NIC's detail shows (0 the cooler on, 1 the cooler gone and the parts bare): a part is pointed at only then. Always 0 on the other cards, which show no parts. */
  detail: () => number;
  /** The controller's lid fades for the zoom seen over its die (screen pixels per layout unit): the machine reads that zoom at `die.stand`. */
  lod: (zoom: number) => void;
  /** Fade this with the cooler too (a power lead plugged into the top edge). It returns what stops that (the lead is pulled or rebuilt). */
  alsoFade: (o: threeTypes.Object3D) => () => void;
  /** The power sockets' mouths, standing: layout x and y, and the depth of the top edge where a plug goes in. */
  sockets: { x: number; y: number; z: number }[];
}
