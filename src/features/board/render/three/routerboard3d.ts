// The router's board as real parts (docs/render/net.md "Inside the NIC and the router"). Behind the five jacks lies a teal PCB in the shell, flat on four standoffs over the plinth, its
// parts up. It never moves: as the camera comes in, the room fades the shell to nothing (`Room3D.setRouterShell`) and the board shows through, where it is. The player turns the camera down
// onto it (or flies to a part: `Rail.lie`) to read the parts: the SoC's lidded BGA with its die, the DRAM, the flash, the WAN PHY and the LAN switch behind the jacks they serve, the radio module
// of the home routers, the power input and its regulator, the crystal, and the label with the router's two MACs. Each a group tagged `router.<part>`. The SoC's die wears the floorplan
// (routerplan.ts) under a lid that fades as the camera nears it, like the CPU's and the NIC's (nicchip3d.ts).
// Sizes are real (23 units a mm). The board is built in its own plate frame (x east, y DOWN from its top edge, z off the component side), as the PCB kit expects, and laid in the router's model
// frame (router3d.ts: x east, y up from the shelf, z toward the viewer): its top edge is the back, its jack side the front. Where the parts lie: routerboardfit3d.ts; how each is built:
// routerparts3d.ts.
import { Group } from 'three';
import type * as threeTypes from 'three';
import { dieShow } from '@/core/render/lod/lod';
import { fadeTree } from '@/core/render/three/artlod';
import type * as geometryTypes from '@/core/render/three/geometry';
import { tag } from '@/core/render/three/pick';
import { ROUTER_DIE, routerInput } from '@/features/network/render/router/routerplan';
import type { DieFloor } from './nicchip3d';
import { ROUTER_SIZE } from './router3d';
import type * as router3dTypes from './router3d';
import { BED, SIDE, routerBoardFit, specOf } from './routerboardfit3d';
import type * as fitTypes from './routerboardfit3d';
import {
  bareBoard,
  benchOn,
  flashPart,
  labelPart,
  memoryPart,
  phyParts,
  powerPart,
  radioPart,
  socPart,
} from './routerparts3d';
import type * as partsTypes from './routerparts3d';

/** A part as it lies in the room: its east-west span (layout x and width), the depth `z` of its middle and the depth `d` it covers, and the world height `y` of its top. */
export interface Lying {
  x: number;
  w: number;
  z: number;
  d: number;
  y: number;
}

/** One body of the board as it lies: its id and where it is in the room (the rails of the detailed view). */
interface RouterBody extends Lying {
  id: string;
}

export interface RouterBoard {
  /** The whole board in the router's model frame (the room places and scales it as the router). Tagged `router`: a click on the bare PCB is a click on the router. */
  root: Group;
  /** How much of the shell is gone (0 whole, 1 gone: `Room3D.setRouterShell`). The parts answer a pick as themselves only once it is mostly gone; before that they are the router. */
  show: (gone: number) => void;
  shown: () => boolean;
  /** The SoC's lid: it fades alone for the zoom, so the machine lists it `apart`. */
  lid: Group;
  /** The die's face for the live layer (`Chips3D.face`), as a NIC's: its parent, the depth over the baked floorplan, the plan's rectangle, where the die lies in the room (its top at `at.y`), how many room units a plan unit is. */
  die: { root: threeTypes.Object3D; z: number; rect: geometryTypes.RectLike; at: Lying; scale: number } | null;
  /** The lid's fade for the zoom seen over the die (screen pixels per room unit). */
  lod: (zoom: number) => void;
  /** Every body as it lies (the rails of the detailed view). */
  bodies: RouterBody[];
  /** The whole board as it lies: its top is the component side. */
  face: Lying;
  fit: fitTypes.BoardFit;
}

/** Where the plate lies: the router's stand and the plate's west and top edges in the router's frame. */
interface Place {
  stand: router3dTypes.RouterStand;
  x0: number;
  height: number;
}

/** The room's frame: a plate rect as it lies is the router's frame mapped to the room (`stand`: its scale, its place on the shelf), and `h` a height over the component side. */
function lyingAt({ stand, x0, height }: Place, r: geometryTypes.RectLike, h: number): Lying {
  return {
    x: stand.ox + stand.k * (x0 + r.x),
    w: stand.k * r.w,
    z: stand.front + stand.k * (BED.z - height + r.y + r.h / 2),
    d: stand.k * r.h,
    y: -stand.oy + stand.k * (BED.y + h),
  };
}

/** A body as it lies in the room. */
function bodyAt(place: Place, b: partsTypes.Placed): RouterBody {
  return { id: b.id, ...lyingAt(place, b.r, b.h) };
}

/** Every part on the bench, in the board's order; returns the SoC's. */
function populate(bench: partsTypes.Bench, floor: DieFloor | undefined): partsTypes.SocBuild {
  bareBoard(bench);
  const soc = socPart(bench, floor);
  memoryPart(bench);
  flashPart(bench);
  phyParts(bench);
  radioPart(bench);
  powerPart(bench);
  labelPart(bench);
  return soc;
}

/** The die's face where it lies; null with no floorplan. */
function dieFace(place: Place, fit: fitTypes.BoardFit, soc: partsTypes.SocBuild): RouterBoard['die'] {
  const { made, dieTop, scale } = soc;
  if (!made) {
    return null;
  }
  return {
    root: made.root,
    z: made.z,
    rect: { x: 0, y: 0, w: ROUTER_DIE.w, h: ROUTER_DIE.h },
    at: lyingAt(place, fit.die, dieTop),
    scale: place.stand.k * scale,
  };
}

export function routerBoard(tier: number, stand: router3dTypes.RouterStand, floor?: DieFloor): RouterBoard {
  const { t, spec } = specOf(tier),
    fit = routerBoardFit(t, stand.depth),
    H = fit.board.h;
  const root = tag(new Group(), 'router'),
    lay = new Group(),
    plate = new Group(),
    x0 = -(ROUTER_SIZE[t]?.w ?? 0) + SIDE;
  // (lying: the plate's z, off the component side, is up; its y, down from the top edge, runs toward the viewer)
  lay.position.set(0, BED.y, BED.z);
  lay.rotation.x = -Math.PI / 2;
  plate.position.set(x0, H, 0);
  lay.add(plate);
  root.add(lay);
  const { bench, placed } = benchOn(plate, { t, spec, fit, input: routerInput(t) });
  const soc = populate(bench, floor),
    place: Place = { stand, x0, height: H };
  let shown = false;
  return {
    root,
    lid: soc.lid,
    die: dieFace(place, fit, soc),
    bodies: placed.map((b) => bodyAt(place, b)),
    fit,
    face: lyingAt(place, fit.board, 0),
    show: (gone) => {
      shown = gone > 0.5;
    },
    shown: () => shown,
    lod: (zoom) => {
      const a = dieShow(zoom * stand.k * soc.scale, ROUTER_DIE.w);
      fadeTree(soc.lid, 1 - a);
      if (soc.made) {
        soc.made.root.visible = a > 0.01;
      }
    },
  };
}
