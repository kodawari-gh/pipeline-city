// The studio's wall on the Build my PC stage (docs/PC_PARTS.md "Build my PC"): a back wall behind the machine with what the stage's power and network
// plug into, so a build is tried against a real supply and a real link. The mains plate (a Swiss triple socket, `swisssocket3d.ts`: the monitor's plug in
// one, the PC's in another, the third free), the ISP's wall
// port (an RJ45 jack, or a QSFP+ cage for the plan copper cannot carry: `ispPort`) with five lights for the plan's tier, a shelf with the router of the game's tier on it, and the lead from the
// port to the router's WAN port (a patch lead, a direct attach lead, or a patch lead with an adapter where the two ports are unlike: `cagePlug`).
// The machine's own cords (`Machine3D`, `wall` option) go to the outlets and from the router's first LAN port to the case's network jack.
// World frame: x east, y up, z toward the viewer; `MM` = 23 units a mm. The plan is pure (the cords and the camera read it); the wall is built from it
// (the pieces: `studiowall/`).
import { Group } from 'three';
import type * as threeTypes from 'three';
import { disposeTree } from '@/core/render/three/geometry';
import { lightJack } from '@/features/network/render/jackleds';
import type * as jackledsTypes from '@/features/network/render/jackleds';
import type { ArtSet } from './artset3d';
import { patchLead } from './studiowall/lead';
import { ispPort } from './studiowall/plan';
import type * as planTypes from './studiowall/plan';
import { ispPlate } from './studiowall/plate';
import { shelfRouter, statusLevel } from './studiowall/router';
import type * as routerTypes from './studiowall/router';
import { buildStill } from './studiowall/still';

export {
  ISP,
  ispPort,
  ispTier,
  JACK_SINK,
  MAINS,
  MM,
  ROUTER_SIZE,
  ROUTER_TIERS,
  routerSolid,
  routerTier,
  wallPlan,
} from './studiowall/plan';
export type { StageWall, WallIn, WallNet, WallPlan } from './studiowall/plan';

export class StudioWall {
  readonly root = new Group();
  private router: Group | null = null;
  private lead: Group | null = null;
  /** The ISP's plate with the jack of the plan's port, and that port's kind as built (null: not yet). */
  private plate: Group | null = null;
  private plateKind: ReturnType<typeof ispPort> | null = null;
  /** The router's tier as built (`undefined`: not yet), and the router and plan the lead is built for. */
  private built: number | null | undefined = undefined;
  private shown = '';
  /** The five lights of the plan's tier on the ISP's plate, and the router's own lights and its jacks' (the link and activity lights of each jack). */
  private readonly dots: threeTypes.MeshStandardMaterial[];
  private status: routerTypes.ShelfRouter['status'] = [];
  private jacks: routerTypes.ShelfRouter['jacks'] = [];
  private net: planTypes.WallNet = { router: null, isp: null };
  /** What takes the router's board away again (its art, its reveals), once it has one. */
  private insides: (() => void) | null = null;

  /** `art`: the set that bakes the router's die and runs its reveals (the stage's queue, run by `lod`); none: the router is its shell alone (the tests). */
  constructor(
    readonly plan: planTypes.WallPlan,
    net: planTypes.WallNet,
    private readonly art?: ArtSet,
  ) {
    this.dots = buildStill(this.root, plan);
    this.set(net);
  }

  /** What the wall shows now: the plate's port for the plan, the router of this tier (a new one is built), the plan's lights, the patch lead. A new router has every jack light out until `lights` sets them. */
  set(net: planTypes.WallNet): void {
    this.net = { ...net };
    if (ispPort(net.isp) !== this.plateKind) {
      this.buildPlate(ispPort(net.isp));
    }
    if (net.router !== this.built) {
      this.buildRouter(net.router);
    }
    const key = `${net.router}|${net.isp}`;
    if (key !== this.shown) {
      this.shown = key;
      this.buildLead(net.router !== null && net.isp !== null);
    }
    for (const [k, m] of this.dots.entries()) {
      m.emissiveIntensity = net.isp !== null && k < net.isp ? 2.2 : 0;
    }
    for (const m of this.status) {
      m.emissiveIntensity = statusLevel(net);
    }
  }

  /**
   * The lights of the router's jacks, from the link's frames (`network/render/jackleds.ts`): the first LAN jack, where the PC's cord plugs in, and the WAN jack, where the
   * patch lead from the wall goes. The other three jacks have no cable and stay dark. Nothing here sets a level by itself.
   */
  lights(v: jackledsTypes.LinkLevels): void {
    lightJack(this.jacks[0], v.lan);
    lightJack(this.jacks[4], v.wan);
  }

  /** Per frame: the router's shell fades for the camera's zoom and its board shows through (`routerInsides`), the die's tiles ask for what the camera needs. */
  lod(cam: threeTypes.PerspectiveCamera, H: number, dpr: number): void {
    this.art?.look(cam, H, dpr);
  }

  dispose(): void {
    this.insides?.();
    this.insides = null;
    this.art?.dispose();
    disposeTree(this.root);
    this.root.clear();
  }

  /** Takes a part that is built again off the wall. */
  private drop(g: Group | null): void {
    if (g) {
      this.root.remove(g);
      disposeTree(g);
    }
  }

  private buildPlate(kind: ReturnType<typeof ispPort>): void {
    this.plateKind = kind;
    this.drop(this.plate);
    this.plate = ispPlate(this.plan, kind);
    this.root.add(this.plate);
  }

  private buildRouter(tier: number | null): void {
    this.built = tier;
    this.insides?.();
    this.insides = null;
    this.drop(this.router);
    this.router = null;
    this.status = [];
    this.jacks = [];
    if (tier === null) {
      return;
    }
    const r = shelfRouter(this.plan, tier, this.art);
    this.insides = r.insides;
    this.status = r.status;
    this.jacks = r.jacks;
    this.router = r.group;
    this.root.add(r.group);
  }

  private buildLead(on: boolean): void {
    this.drop(this.lead);
    this.lead = null;
    if (!on) {
      return;
    }
    this.lead = patchLead(this.plan, this.net);
    this.root.add(this.lead);
  }
}
