// The words of the power lens (`net.ts`): what each place draws, the cables that are out, the scale and its legend.
import type { V3 } from '@/core/render/three/rope';
import type { AirTag } from '../air/airtags';
import * as ledger from './ledger';
import type { BoxOf, PowerShape } from './net';

/** The words of a cable that is out. */
const WARNINGS: Readonly<Record<string, string>> = {
  pcmains: 'PLUG THE PC IN',
  monmains: 'PLUG THE MONITOR IN',
  atx: 'NO MAIN POWER',
  cpu: 'NO CPU POWER',
};
const warningOf = (id: string): string => WARNINGS[id] ?? (id.startsWith('pcie') ? 'NO CARD POWER' : 'NO FAN POWER');

/** The names of the kinds of part the lens puts a draw beside. */
const NAMES: Readonly<Record<string, string>> = {
  cpu: 'CPU',
  ram: 'RAM',
  nic: 'NIC',
  gpu: 'GPU',
  npu: 'NPU',
  tpm: 'TPM',
  storage: 'DRIVE',
};

const over = (p: V3, dx: number, [dy, dz]: readonly [number, number]): V3 => [p[0] + dx, p[1] + dy, p[2] + dz];

/** The source: the wall's words over the socket the PC's cord comes out of (the cord's own end). */
function wallTags(shape: PowerShape, l: ledger.Ledger): AirTag[] {
  if (!shape.wall) {
    return [];
  }
  return [
    {
      id: 'p.wall',
      at: shape.wallWords ?? over(shape.wall, 0, [260, 120]),
      text: `WALL ${ledger.wattsText(l.wallW)}`,
      tone: 'watts',
      role: 'source',
      anchor: 'l',
    },
  ];
}

/** The supply takes the mains in and hands the power on. */
function supplyTags({ psu }: PowerShape, l: ledger.Ledger): AirTag[] {
  if (!psu) {
    return [];
  }
  return [
    {
      id: 'p.psu',
      at: [(psu.min[0] + psu.max[0]) / 2, psu.max[1] + 80, psu.max[2]],
      text: `SUPPLY ${ledger.wattsText(l.loadW)} / ${Math.round(l.budgetW)} W`,
      tone: l.tripped ? 'warn' : 'watts',
      role: 'hub',
      anchor: 'c',
    },
  ];
}

/** The regulators hand the power on again: what each hands on, and what it wastes on the way. */
function regulatorTags(shape: PowerShape, l: ledger.Ledger): AirTag[] {
  const rails = [
    ['node.vrm', 'CPU VRM', l.vrm.cpu],
    ['node.dvrm', 'RAM VRM', l.vrm.ram],
  ] as const;
  return rails.flatMap(([id, name, rail]): AirTag[] => {
    const nd = shape.nodes.find((x) => x.id === id);
    if (!nd || rail.out + rail.loss < 0.05) {
      return [];
    }
    const lost = rail.loss >= 0.05 ? ` (${ledger.wattsText(rail.loss)} lost)` : '';
    return [
      {
        id: `p.${id}`,
        at: over(nd.at, 0, [nd.ey[1] + 60, 80]),
        text: `${name} ${ledger.wattsText(rail.out)}${lost}`,
        tone: 'watts',
        role: 'hub',
        anchor: 'c',
        minor: true,
      },
    ];
  });
}

function monitorTags(shape: PowerShape, l: ledger.Ledger): AirTag[] {
  if (!shape.monitor || !l.hasMonitor) {
    return [];
  }
  return [
    {
      id: 'p.monitor',
      at: over(shape.monitor, 0, [200, 100]),
      text: `MONITOR ${ledger.wattsText(l.monW)}`,
      tone: 'watts',
      role: 'use',
      anchor: 'r',
    },
  ];
}

/** What a part's draw is read from. */
interface Draws {
  l: ledger.Ledger;
  box: BoxOf;
}

/** The draw of one group of parts, over the box round them. */
function groupTags(name: string, ids: readonly string[], { l, box }: Draws): AirTag[] {
  const boxes = ids.flatMap((id) => box(id) ?? []);
  if (boxes.length === 0) {
    return [];
  }
  const left = Math.min(...boxes.map((b) => b.min[0])),
    right = Math.max(...boxes.map((b) => b.max[0])),
    top = Math.max(...boxes.map((b) => b.max[1])),
    front = Math.max(...boxes.map((b) => b.max[2]));
  const w = ids.reduce((t, id) => t + (l.part.get(id) ?? 0), 0);
  return [
    {
      id: `p.${ids[0] ?? ''}`,
      at: [(left + right) / 2, top + 40, front],
      text: `${name} ${ledger.wattsText(w)}`,
      tone: 'watts',
      role: 'use',
      anchor: 'c',
      minor: true,
    },
  ];
}

/** What each kind of part takes, over its box (a drive on its own: the drives stand far apart). */
function kindTags(draws: Draws): AirTag[] {
  return [...draws.l.kinds].flatMap(([kind, k]) => {
    const name = NAMES[kind];
    if (name === undefined || k.w < 0.05) {
      return [];
    }
    const groups = kind === 'storage' ? k.ids.map((id) => [id]) : [k.ids];
    return groups.flatMap((ids) => groupTags(name, ids, draws));
  });
}

/** The fans: the hub carries the case fans' cords on to each fan (a heatsink's own fan rides its header, and glows on its own). */
function fanTags(shape: PowerShape, l: ledger.Ledger): AirTag[] {
  const w = l.cable.get('sysfan') ?? 0;
  if (!shape.hub || w < 0.05) {
    return [];
  }
  return [
    {
      id: 'p.fans',
      at: over(shape.hub, 0, [160, 60]),
      text: `FAN HUB ${ledger.wattsText(w)}`,
      tone: 'watts',
      role: 'hub',
      anchor: 'c',
      minor: true,
    },
  ];
}

/** A cable that is out: its words at the open socket. And the missing supply. */
function warnTags(shape: PowerShape, l: ledger.Ledger): AirTag[] {
  const out = shape.rings.flatMap((r): AirTag[] => {
    const at = l.missing(r.cable) ? shape.seats.get(r.cable) : undefined;
    if (!at) {
      return [];
    }
    const id = `p.${r.cable}.warn`;
    return [{ id, at: over(at, 0, [r.r + 120, 80]), text: warningOf(r.cable), tone: 'warn', anchor: 'c' }];
  });
  const atx = l.hasPsu ? undefined : shape.seats.get('atx');
  if (atx) {
    out.push({ id: 'p.nopsu', at: over(atx, 0, [520, 80]), text: 'NO POWER SUPPLY', tone: 'warn', anchor: 'c' });
  }
  return out;
}

/** The scale, under the first words, and under it what the colours say: the three roles. */
function scaleTags(tags: readonly AirTag[], refW: number): AirTag[] {
  const lead = tags.find((t) => t.tone !== 'warn');
  if (!lead) {
    return [];
  }
  const base = { at: lead.at, text: '', tone: 'dim', anchor: lead.anchor } as const;
  return [
    { ...base, id: 'p.scale', scale: [0, Math.round(refW)], unit: 'W', under: lead.id },
    { ...base, id: 'p.legend', legend: true, under: 'p.scale' },
  ];
}

/** All the words of one snapshot, in the order the lens lays them out. */
export function tagsOf(shape: PowerShape, draws: Draws): AirTag[] {
  const { l } = draws;
  const tags = [
    ...wallTags(shape, l),
    ...supplyTags(shape, l),
    ...regulatorTags(shape, l),
    ...monitorTags(shape, l),
    ...kindTags(draws),
    ...fanTags(shape, l),
    ...warnTags(shape, l),
  ];
  return [...tags, ...scaleTags(tags, l.refW)];
}
