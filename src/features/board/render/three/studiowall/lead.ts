// The patch lead of the studio's wall (studiowall3d.ts), from the ISP's port to the router's WAN port.
import { Group } from 'three';
import type { V3 } from '@/core/render/three/rope';
import { seatPlug } from '../cablerig3d';
import { cagePlug, qsfpAt, rj45Jack, rj45Plug } from '../plugs3d';
import { routerPort } from '../router3d';
import { cableMesh, hangPts } from '../wires3d';
import type * as wiresTypes from '../wires3d';
import { ispPort, JACK_SINK, MM, routerSolid } from './plan';
import type * as planTypes from './plan';

const LOOK: wiresTypes.Look = { r: 40, base: '#caa24a', accent: null },
  TONE = 0xca_a2_4a;

/** A plug in the port whose face is at `at`. */
const seated = (at: V3, plug: Parameters<typeof seatPlug>[1]): ReturnType<typeof seatPlug> =>
  seatPlug({ at: [at[0], at[1], at[2] - JACK_SINK], axis: [0, 0, 1] }, plug);

/** The two plugs: each end follows its port, and the port at the other end: two RJ45 jacks take a patch lead, two QSFP+ cages a direct attach lead, and a lead between unlike ports is a patch lead with an adapter in the cage. */
function leadEnds(p: planTypes.WallPlan, net: planTypes.WallNet): ReturnType<typeof seatPlug>[] {
  const jack = rj45Jack(MM, LOOK.r, TONE),
    cage = qsfpAt(MM, LOOK.r, TONE),
    plate = ispPort(net.isp),
    wan = routerPort(net.router);
  const a = seated(p.isp.jack, plate === 'qsfp' ? cagePlug(cage, wan) : rj45Plug(jack)),
    b = seated(p.router.wan, wan === 'qsfp' ? cagePlug(cage, plate) : rj45Plug(jack));
  return [a, b];
}

export function patchLead(p: planTypes.WallPlan, net: planTypes.WallNet): Group {
  const g = new Group(),
    ends = leadEnds(p, net);
  g.add(...ends.map((e) => e.root));
  const env: wiresTypes.Env = {
    planes: [{ n: [0, 0, 1], d: p.face.z + 80 }],
    solids: [routerSolid(p, net.router)],
  };
  const [from, to] = ends.flatMap((e) => e.strands.slice(0, 1));
  if (from && to) {
    g.add(cableMesh(hangPts(from, to, { look: LOOK, env, slack: 1.12, extra: 500, stiff: 0.35, n: 30 }), LOOK));
  }
  g.name = 'wall.lead';
  return g;
}
