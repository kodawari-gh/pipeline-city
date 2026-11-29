// Words for the parts of an AI card the board draws (docs/ACCEL.md "NPU internal view", render/board/npulayout.ts): the lid, the blocks of its die, each tile
// register, each row of the descriptor queue and each multiply-accumulate cell of the array. An id is the card's slot and the part: `pcie1.array`,
// `pcie1.mac2x3`. Pure. It imports nothing from logic.ts (logic.ts imports this).

import * as specs from '../../board/sim/specs';
import type { Snapshot } from '@/worker/game/game';
import { GPU_HOP_TICKS, NpuOp } from '@/core/sim/memmap';
import type { Description } from '@/core/ui/regions';

const ID =
  /^(?<slot>pcie\d+)\.(?<part>lid|host|ctl|desc|tiles|array|post|cardmem|mac(?<macRow>\d+)x(?<macCol>\d+)|tile(?<tile>\d+)|entry(?<entry>\d+))$/u;

/** Is this one of an AI card's part ids? */
export const isNpuId = (id: string): boolean => ID.test(id);

const hex = (n: number): string => `0x${(n >>> 0).toString(16)}`;
const UNKNOWN_OP = 'Nothing this card knows: it stops the launch with a fault.';
const OP = ['no operation', 'load', 'matmul', 'macc', 'bias', 'relu', 'store', 'layer'];
const OP_PLAIN = [
  UNKNOWN_OP,
  'copies a tile of numbers from card memory into one of the tile registers.',
  'multiplies two tiles and leaves the result in the accumulators of the array.',
  'multiplies two tiles and adds the result to what the accumulators already hold.',
  'adds one number to every cell of a row of the accumulators, a bias for each row.',
  'turns every negative sum into 0.',
  'writes the accumulators back to card memory.',
  'does a whole dense layer in one step: the weights times the activations plus the bias, then relu, tile after tile.',
];

/** What the card costs a descriptor, in card ticks, on a grid of `K` (a layer's cost depends on its size). */
const costOf = (op: number, K: number): string => {
  switch (op) {
    case NpuOp.Load:
    case NpuOp.Store:
    case NpuOp.Bias: {
      return `${1 + K} ticks`;
    }
    case NpuOp.Matmul:
    case NpuOp.Macc: {
      return `${2 + 3 * K} ticks`;
    }
    case NpuOp.Relu: {
      return '2 ticks';
    }
    default: {
      return 'by its size';
    }
  }
};

type NpuSnap = NonNullable<Snapshot['npus']>[number];

/** What the words need of one card: what it is doing, its device and its spec. */
interface Card {
  v: NpuSnap | undefined;
  dev: Snapshot['devices'][number] | undefined;
  spec: specs.CardSpec | undefined;
  /** The grid of the array; 0 when unknown. */
  K: number;
  memK: number;
  cells: string;
  now: string;
}

const phaseWords = (v: NpuSnap | undefined): string => {
  if (!v) {
    return 'off';
  }
  if (v.phase === 'idle') {
    return 'idle';
  }
  if (v.phase === 'run') {
    return `running descriptor ${v.index + 1} of ${v.count}`;
  }
  return v.phase === 'in' ? 'launch crossing the link' : 'answer crossing the link';
};

function cardOf(slot: string, s: Snapshot | null | undefined): Card {
  const dev = s?.devices.find((d) => d.slot === slot && d.kind === 'npu');
  const found = dev ? specs.getSpec(dev.spec) : undefined;
  const spec = found?.kind === 'npu' ? found : undefined;
  const v = s?.npus?.find((x) => x.slot === slot);
  const K = v?.grid ?? spec?.npu?.grid ?? 0;
  return {
    v,
    dev,
    spec,
    K,
    memK: Math.round((v?.memBytes ?? spec?.npu?.memBytes ?? 0) / 1024),
    cells: K > 0 ? `${K} x ${K}` : 'K x K',
    now: phaseWords(v),
  };
}

const describeCell = ({ v, K }: Card, r: number, c: number): Description => ({
  title: `Cell ${r}, ${c}`,
  plain: `One multiply-accumulate cell. It multiplies the two numbers that reach it and adds the product to the sum it keeps. Row ${r} of the first tile and column ${c} of the second meet here, and the cell passes both numbers on, to the right and downwards, so its neighbours get them a tick later.`,
  nerd:
    v && K > 0
      ? `sum ${v.acc[r * K + c] ?? 0} | cell ${r * K + c} of ${K * K} | one multiply and one add a tick`
      : 'one multiply and one add a tick | passes its inputs east and south',
});

const describeTile = ({ v, cells }: Card, t: number): Description => ({
  title: `Tile register ${t}`,
  plain: `One of four small registers, each holding a ${cells} tile of numbers. A load fills it from card memory; a matrix product takes two of them. It lights up once something has been loaded into it.`,
  nerd: v
    ? `t${t} ${v.tiles[t] === true ? 'loaded this launch' : 'not loaded yet'} | ${cells} words of 32 bit`
    : `${cells} words of 32 bit | filled by a load`,
});

/** Where the card stands against row `k` of its list. */
const rowState = (index: number, k: number): string => {
  if (index === k) {
    return ' | on it now';
  }
  return index > k ? ' | done' : '';
};

function describeEntry({ v, K }: Card, k: number): Description {
  const d = v?.list[k];
  return {
    title: `Descriptor ${k}`,
    plain: d
      ? `Row ${k} of the list the CPU left in card memory: ${OP[d.op] ?? 'an unknown operation'} ${OP_PLAIN[d.op] ?? UNKNOWN_OP}`
      : `Row ${k} of the list the CPU leaves in card memory: an operation and its operands. The card runs the rows from the top, one at a time.`,
    nerd:
      v && d && K > 0
        ? `${OP[d.op] ?? `op ${d.op}`} | a ${hex(d.a)} | b ${hex(d.b)} | ${costOf(d.op, K)}${rowState(v.index, k)}`
        : 'four words: op, a, b, c | cost by the operation and the grid',
  };
}

const describeLid = ({ v, dev, spec, cells, memK, now }: Card): Description => ({
  title: 'AI card',
  plain:
    'A card that does one thing fast: multiply grids of numbers, the heart of a neural network. The CPU leaves it a list of small jobs and starts it; it works down the list on its own. Zoom in and the lid fades away to show its parts.',
  nerd: `${spec ? spec.name : 'AI card'} | ${cells} multiply-accumulate cells${memK > 0 ? ` | ${memK}K card memory` : ''}${v ? ` | ${now} | ${v.launches} launches` : ''}${dev ? ` | ${dev.tempC.toFixed(0)} C` : ''}`,
});

function describeHost({ v, spec, now }: Card): Description {
  const lanes = spec?.pcieWidth ?? 0;
  return {
    title: 'PCIe link',
    plain:
      "The card's connection to the machine through its slot. A launch crosses it on the way in and the answer on the way out, and it lights up while that happens. The CPU also fills card memory through it, before the launch.",
    nerd: `${GPU_HOP_TICKS} card ticks each way${lanes > 0 ? ` | ${specs.pcieLabel(lanes)}` : ''}${v ? ` | now ${now}` : ''}`,
  };
}

const describeControl = ({ v }: Card): Description => ({
  title: 'Control registers',
  plain:
    'What the CPU writes to start the card: where the list of jobs lies in card memory (desc), how many there are (count), and the go command. It then reads the status until it says done. The cycles register tells how long the last launch took on the card.',
  nerd: v
    ? `status ${[v.busy && 'busy', v.error && 'error', v.done && 'done'].filter(Boolean).join(' ') || 'idle'} | desc ${hex(v.descAt)} | count ${v.count} | cycles ${v.cycles} | fault ${v.fault}`
    : 'status, cmd, desc, count, grid, memory size, cycles, fault | word access',
});

const describeQueue = ({ v, K, now }: Card): Description => ({
  title: 'Descriptor queue',
  plain:
    'The list of small jobs the CPU left in card memory: load a tile, multiply two tiles, add a bias, relu, store, or a whole layer at once. The card walks down it one row at a time. The bright row is the one it is on, the green ones are done.',
  nerd: `four words each: op, a, b, c | ${K > 0 ? `load, store, bias ${1 + K} ticks, matmul ${2 + 3 * K}, relu 2` : 'cost by the operation and the grid'}${v ? ` | ${now}` : ''}`,
});

const loadedTiles = (v: NpuSnap): string =>
  v.tiles
    .map((t, k) => (t ? `t${k}` : ''))
    .filter(Boolean)
    .join(' ') || 'none';

const describeTiles = ({ v, cells }: Card): Description => ({
  title: 'Tile registers',
  plain: `Four small registers, each holding a ${cells} tile of numbers. A load fills one from card memory; a matrix product reads two of them and feeds the array. A tile lights up once it holds something.`,
  nerd: `4 tiles of ${cells} words${v ? ` | loaded: ${loadedTiles(v)}` : ''}`,
});

const describeArray = ({ v, K, cells }: Card): Description => ({
  title: 'MAC array',
  plain: `A grid of ${cells} cells that each multiply two numbers and add the product to a sum they keep. One tile comes in from the west and the other from the north, and the numbers pass from cell to cell, right and down, so every cell meets the right pair at the right moment. The wave of light is the data moving through. A bigger grid finishes a big product in fewer steps, but each step costs the same set-up.`,
  nerd:
    K > 0
      ? `${K * K} cells | a product takes ${2 + 3 * K} ticks: set-up 2, ${K} to fill, ${K} rows out, ${K} to drain${v ? ` | ${v.descriptors} descriptors run since power-on` : ''}`
      : 'set-up, fill, rows out, drain',
});

const describePost = ({ K }: Card): Description => ({
  title: 'Bias and relu',
  plain:
    'The stage the sums pass on their way out of the array. The bias unit adds one number to every cell of a row; the relu unit turns every negative sum into 0, which is what a neural network layer does after each product.',
  nerd: `bias: ${K > 0 ? 1 + K : 'K + 1'} ticks | relu: 2 ticks | out = max(0, sum + bias)`,
});

const describeMemory = ({ v, memK }: Card): Description => ({
  title: 'Card memory',
  plain:
    "The card's own memory, one square per 64 bytes, drawn like the RAM view: the brighter a square, the fuller it is. The CPU copies the activations, the weights, the biases and the descriptor list in with plain stores, one word at a time, before a launch, and reads the result out the same way after it. Pink is the descriptor list, amber weights, violet biases, green results, cyan data. A magenta outline is a write, a cyan outline a read; the card's own reads and writes while a step runs and the CPU's copies across the bus both show here.",
  nerd:
    memK > 0
      ? `${memK}K | cleared at power-on${v && v.count > 0 ? ` | list at ${hex(v.descAt)}, ${v.count * 16} bytes` : ''}`
      : 'cleared at power-on',
});

const BLOCKS: Record<string, (c: Card) => Description> = {
  lid: describeLid,
  host: describeHost,
  ctl: describeControl,
  desc: describeQueue,
  tiles: describeTiles,
  array: describeArray,
  post: describePost,
  cardmem: describeMemory,
};

/** Describe a card part by its id; null when the id is not one. `s` adds what the card is doing right now. */
export function describeNpuId(id: string, s?: Snapshot | null): Description | null {
  const m = ID.exec(id);
  if (!m) {
    return null;
  }
  const [, slot = '', part = '', row, col, tile, entry] = m;
  const card = cardOf(slot, s);
  if (row !== undefined) {
    return describeCell(card, Number(row), Number(col));
  }
  if (tile !== undefined) {
    return describeTile(card, Number(tile));
  }
  if (entry !== undefined) {
    return describeEntry(card, Number(entry));
  }
  return BLOCKS[part]?.(card) ?? null;
}
