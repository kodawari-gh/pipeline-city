// The case's front-panel leads as rigs (casetray3d.ts), one for each header the fitted board has.
import type { RopeEnd, V3 } from '@/core/render/three/rope';
import { BOARD_Z } from '@/features/room/render/three/roomplan';
import { GEO } from '../../layout/layout';
import type { CableRig } from '../cablerig3d';
import { fanPlug } from '../sockets3d';
import { fromSlot, hangPts } from '../wires3d';
import type * as wires3dTypes from '../wires3d';
import { LEADS, leadHole, panelId } from './leadLooks';

/** What a lead's hand-run sleeve wears where its wires differ (the switch and LED wires: a mid grey between their colours). */
const BUNDLE: wires3dTypes.Look = { r: 6, base: '#6b6f78', accent: null };

type Header = (typeof GEO.hdrs)[number];

interface Lead {
  h: Header;
  looks: readonly wires3dTypes.Look[];
  plug: string;
}

/** One lead's rig: from its ends in the hole (`fixed`) to its header. */
function leadRig({ h, looks, plug }: Lead, fixed: RopeEnd[], env: wires3dTypes.Env): CableRig {
  const rect = { x: h.x, y: h.y, w: h.cols * 52 + 24, h: h.rows * 52 + 24 },
    deck = { n: [0, 0, 1] as V3, d: BOARD_Z };
  const [first = BUNDLE] = looks,
    look = looks.length > 1 ? BUNDLE : first,
    o = { slack: 1.25, extra: 120, n: 16 };
  return {
    id: panelId(h.name),
    name: `the ${h.name.replace('_', ' ')} header`,
    target: null,
    look,
    looks,
    env,
    fixed,
    canSeat: true,
    deck,
    n: o.n,
    stiff: 0.5,
    lead: look.r * 2.5,
    engage: 70,
    inert: true,
    // (the plug on its header, pushed in from the glass side, its wires spread across its top: where the build always had them)
    model: () => {
      const p = fanPlug(rect, plug);
      return {
        root: p.root,
        strands: looks.map((_, k): RopeEnd => ({
          at: [p.end.at[0] + (k - (looks.length - 1) / 2) * 26, p.end.at[1], p.end.at[2]],
          dir: p.end.dir,
        })),
      };
    },
    seat: { at: [rect.x + rect.w / 2, -(rect.y + rect.h / 2), BOARD_Z + 150], axis: [0, 0, 1] },
    seated: (ex) =>
      ex.flatMap((e, k) => {
        const from = fixed[k],
          wire = looks[k];
        return from && wire ? [hangPts(from, e, { ...o, look: wire, env })] : [];
      }),
  };
}

/**
 * The case's front-panel leads, one rig each (`panel:F_PANEL`, `panel:USB_2`, `panel:USB_3`, `panel:ARGB`, west to east as they hang), each from its share of
 * the hole under the board's south edge to its header on the fitted board. Rigs, so that Build my PC's hand runs them out and plugs them when the board goes
 * in, and pulls them and takes them back when it comes out (`BuildStage.plugPanel`); the sim has no such cables, the stage keeps which are plugged.
 * A board has the headers its tier has: a lead with no header has no rig.
 */
export function panelRigs(env: wires3dTypes.Env): CableRig[] {
  const leads = GEO.hdrs
    .flatMap((h): Lead[] => {
      const lead = LEADS[h.name];
      return lead ? [{ h, looks: lead.looks, plug: lead.plug }] : [];
    })
    .toSorted((a, b) => a.h.x - b.h.x);
  const from = fromSlot(
    leadHole(),
    leads.reduce((n, l) => n + l.looks.length, 0),
  );
  let i = 0;
  return leads.map((lead) => {
    const fixed = from.slice(i, i + lead.looks.length);
    i += lead.looks.length;
    return leadRig(lead, fixed, env);
  });
}
