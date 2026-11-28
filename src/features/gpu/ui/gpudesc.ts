// Words for the parts of a graphics card the board draws (docs/ACCEL.md "Art as built", render/board/gpulayout.ts): the fans, the lanes, the
// banks, the registers, the mask and its stack, the program counter, the card memory, the PCIe link and the heatsink. An id is the card's slot
// and the part: `pcie1.lane3`. Pure. It imports nothing from logic.ts (logic.ts imports this).

import * as specs from '../../board/sim/specs';
import type * as part from './gpudescpart';
import { DIE_PARTS } from './gpudescdie';
import { RUN_PARTS } from './gpudescrun';
import type { Snapshot } from '@/worker/game/game';
import type { Description } from '@/core/ui/regions';

// An id is the slot and a part: a numbered one (`fan0`, `lane3`, `bank1`, `warp2`), a block of the die by its plan id (`pcie`, `launch`, `fetch`, `regs`,
// `sm1.lanes`, the frame `sm0`), the mask stack or the shroud. (`link` and `mem` are the older names of `pcie` and `dram`.)
const ID = /^(?<slot>pcie\d+)\.(?<part>[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)?)$/u;
const KINDS = new Set([
  'fan',
  'lane',
  'bank',
  'warp',
  'regs',
  'mask',
  'maskstack',
  'pc',
  'mem',
  'link',
  'fins',
  'pcie',
  'launch',
  'fetch',
  'decode',
  'sched',
  'warps',
  'lanes',
  'coal',
  'arb',
  'banks',
  'l1',
  'l2',
  'dram',
  'sm',
]);
const PART = /^(?:sm\d+\.)?(?<kind>[a-z]+?)(?<n>\d*)$/u;
/** The part's kind (a block's id without its SM prefix and number) and its number. */
function partOf(name: string): { kind: string; n: number } | null {
  // `l1` and `l2` end in digits that belong to their name
  if (/^(?:sm\d+\.)?l[12]$/u.test(name)) {
    return { kind: name.slice(-2), n: 0 };
  }
  const { kind = '', n = '' } = PART.exec(name)?.groups ?? {};
  return KINDS.has(kind) ? { kind, n: Number(n) } : null;
}

/** An id taken apart: the slot, the part's name, kind and number. */
function parseId(id: string): { slot: string; name: string; kind: string; n: number } | null {
  const { slot = '', part: name = '' } = ID.exec(id)?.groups ?? {};
  const found = name === '' ? null : partOf(name);
  return found ? { slot, name, ...found } : null;
}

/** Is this one of a graphics card's part ids? */
export const isGpuId = (id: string): boolean => parseId(id) !== null;

/** The older names of two kinds. */
const ALIASES: Record<string, string> = { link: 'pcie', mem: 'dram' };

const fan: part.Describe = ({ n, dev, spec, card }) => ({
  title: 'Card fan',
  plain:
    'One of the fans on the top edge of the card. It turns faster as the card heats up and works harder while a kernel runs.',
  nerd:
    dev && spec
      ? `${card}: ${dev.tempC.toFixed(0)} C now, throttles at ${spec.thermal.throttleC} C, damage at ${spec.thermal.damageC} C | fan ${n + 1}`
      : 'speed follows the temperature of the card; the fans are art, not a part you buy',
});

const fins: part.Describe = ({ spec, card }) => ({
  title: 'Heatsink',
  plain:
    "The card's own cooler under the shroud: fins the fans blow across. It is part of the card, not a part you can change.",
  nerd: spec ? `${card}: throttles at ${spec.thermal.throttleC} C` : 'built into the card; its heat adds to the case',
});

/** What a card's spec says about its shape: warps, SMs and the words of a memory line (1 each where it says nothing). */
function shapeOf(cfg: specs.CardSpec['gpu']): Pick<part.Part, 'warps' | 'sms' | 'line'> {
  return {
    warps: cfg && 'warps' in cfg ? cfg.warps : 1,
    sms: cfg && 'sms' in cfg ? cfg.sms : 1,
    line: cfg && 'lineWords' in cfg ? cfg.lineWords : 1,
  };
}

/** The installed card in a slot and what it is doing now. */
function cardIn(slot: string, s: Snapshot | null | undefined): Pick<part.Part, 'dev' | 'spec' | 'g'> {
  const dev = s?.devices.find((d) => d.slot === slot && d.kind === 'gpu');
  // a device of kind `gpu` has a card spec
  const spec = dev ? (specs.getSpec(dev.spec) as specs.CardSpec | undefined) : undefined;
  return { dev, spec, g: s?.gpus?.find((x) => x.slot === slot) };
}

/** Everything the words of one part are written from. */
function partFor({ slot, name, n }: { slot: string; name: string; n: number }, s?: Snapshot | null): part.Part {
  const { dev, spec, g } = cardIn(slot, s);
  const sm = /(?<=^sm)\d+(?=\.)/u.exec(name)?.[0];
  const cfg = spec?.gpu;
  return {
    n,
    sm,
    dev,
    spec,
    g,
    cfg,
    card: spec ? spec.name : 'graphics card',
    lanes: g?.lanes ?? cfg?.lanes,
    banks: g?.banks ?? cfg?.banks,
    ...shapeOf(cfg),
    where: sm === undefined ? '' : ` | SM ${sm}`,
  };
}

/** Describe a card part by its id; null when the id is not one. `s` adds what the card is doing right now. */
export function describeGpuId(id: string, s?: Snapshot | null): Description | null {
  const found = parseId(id);
  if (!found) {
    return null;
  }
  const kind = ALIASES[found.kind] ?? found.kind;
  const describe = RUN_PARTS[kind] ?? DIE_PARTS[kind] ?? (kind === 'fan' ? fan : fins);
  return describe(partFor(found, s));
}
