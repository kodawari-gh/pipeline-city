// Words for the card parts that show a launch's state: the lanes, banks, registers, mask, program counter, memory and link.

import { GPU_HOP_TICKS } from '@/core/sim/memmap';
import * as part from './gpudescpart';

const lane: part.Describe = ({ n, g, lanes }) => {
  const of = lanes === undefined || lanes === 0 ? '' : ` of ${lanes}`;
  return {
    title: `Lane ${n}`,
    plain:
      "One of the card's lanes, a small arithmetic unit. Every lane runs the same instruction at once, each on its own data. A lane the mask switches off stays dark and does nothing for that instruction.",
    nerd: g
      ? `lane ${n} of ${g.lanes} | ${((g.mask >>> n) & 1) === 1 ? 'on' : 'off'} under the mask now (${hex(g.mask)})`
      : `lane ${n}${of} | runs when its mask bit is set`,
  };
};

const bank: part.Describe = ({ n, g, banks }) => ({
  title: `Memory bank ${n}`,
  plain:
    'The card memory is split into banks, and a bank serves one address per cycle. When several lanes reach into the same bank at different addresses they queue, and the access takes several cycles. Lanes that read the very same address share one access.',
  nerd: g
    ? `bank ${n} of ${g.banks} | word w lives in bank w % ${g.banks} | ${g.stats.conflictCycles} cycles lost to conflicts this launch`
    : `word w lives in bank w % ${banks ?? 'banks'}; the busiest bank sets the cost of an access`,
});

const regs: part.Describe = ({ lanes }) => ({
  title: 'Vector registers',
  plain:
    'Eight registers, v0 to v7, each holding one value per lane. An instruction reads and writes a whole row at once. Only the lanes the mask leaves on are written. The row an instruction writes lights up.',
  nerd: `8 registers x ${lanes ?? 'N'} lanes x 32 bit | a cell is bright when its lane holds a non-zero value`,
});

const mask: part.Describe = ({ g }) => ({
  title: 'Execution mask',
  plain:
    'One bit per lane: lit means the lane takes part in the instruction. When the lanes disagree at an if, the card runs both sides one after the other, each under its own mask, and the lanes that sit out waste that time.',
  nerd: g
    ? `mask ${hex(g.mask)} | ${g.stats.idleLaneSlots} lane slots idle through divergence this launch`
    : 'mseteq / msetne / msetlt / msetge narrow it; melse flips it',
});

const maskstack: part.Describe = ({ g }) => ({
  title: 'Mask stack',
  plain:
    'Where the card saves the mask while it runs an if and an else: mpush stores it, melse switches to the other side, mpop restores it. It holds eight levels.',
  nerd: g ? `depth ${g.stack.length} of 8` : 'mpush, melse, mpop | 8 levels deep',
});

const pc: part.Describe = ({ g }) => ({
  title: 'Program counter',
  plain:
    'Which instruction of the kernel the card is on, and what it does. The card runs far faster than an eye can follow, so the view replays its last instructions in slow motion.',
  nerd: g
    ? `pc ${hex(g.pc)} | ${g.stats.instructions} instructions, ${g.stats.cycles} cycles this launch`
    : 'one instruction per cycle; a conflicted vld / vst takes one cycle per extra access',
});

const dram: part.Describe = ({ g, spec, banks }) => {
  const bytes = g?.memBytes ?? spec?.gpu?.memBytes;
  return {
    title: 'Card memory',
    plain:
      "The card's own small memory. The CPU copies the kernel and its data in with plain stores before a launch and the result out after it, so a tiny job costs more to send than to run.",
    nerd:
      bytes === undefined
        ? 'banked word memory, cleared at power-on'
        : `${Math.round(bytes / 1024)}K in ${String(banks)} bank${part.plural(banks)} | cleared at power-on`,
  };
};

const pcie: part.Describe = ({ g }) => ({
  title: 'PCIe link',
  plain:
    "The card's connection to the machine through its slot. A launch crosses it on the way in, and the answer crosses it on the way out. The block lights up while that happens.",
  nerd: `${GPU_HOP_TICKS} card ticks each way${g ? ` | now ${g.phase}` : ''}`,
});

const launch: part.Describe = ({ g }) => ({
  title: 'Launch registers',
  plain:
    'The registers the CPU writes to start a kernel: where it is in card memory, how many lanes to run, and the go flag. The card starts running the moment the go flag is set.',
  nerd: g ? `${g.launches} launches so far | now ${g.phase}` : 'written through the PCIe window',
});

function hex(n: number): string {
  return `0x${(n >>> 0).toString(16)}`;
}

export const RUN_PARTS: Record<string, part.Describe> = {
  lane,
  bank,
  regs,
  mask,
  maskstack,
  pc,
  dram,
  pcie,
  launch,
};
