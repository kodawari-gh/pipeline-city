// Words for the blocks of a card's die: the front end, the warps, the lanes, the path to memory and the SMs.

import * as part from './gpudescpart';

const fetch: part.Describe = ({ cfg, where }) => ({
  title: 'Fetch',
  plain:
    'Reads the next instruction of the kernel from card memory, at the program counter, and hands it to the decoder.',
  nerd: `${cfg && 'warps' in cfg ? 'one instruction a cycle for the whole SM' : 'one instruction at a time, nothing overlaps'}${where}`,
});

const decode: part.Describe = ({ where }) => ({
  title: 'Decode',
  plain:
    'Splits the instruction word into its fields (the operation, the registers, the constant) and raises the control lines that tell the lanes, the memory and the mask what to do.',
  nerd: `fields: op 7, rd 4, rs1 4, rs2 4, imm 13 bits${where}`,
});

const sched: part.Describe = ({ warps, where }) => ({
  title: 'Warp scheduler',
  plain:
    'Each cycle it picks one warp that is ready and sends its next instruction down the card. A scoreboard remembers which registers a warp is still waiting for (a load on its way), so a warp that waits steps aside and another one runs.',
  nerd: `${warps} warp${part.plural(warps)} per SM | round robin among the ready | scoreboard: a bit per register and warp${where}`,
});

const warp: part.Describe = ({ n, warps, sms }) => ({
  title: `Warp ${n}`,
  plain:
    'A group of lanes that move together. It has its own program counter, its own mask and its own mask stack, so a branch that splits this warp does not slow the other one down.',
  nerd: `warp ${n % warps} of ${warps}${sms > 1 ? ` on SM ${Math.floor(n / warps)}` : ''} | pc, mask and 8-deep stack of its own`,
});

const warpChips: part.Describe = ({ warps, where }) => ({
  title: 'Warps',
  plain:
    'The warps of this SM, each with its own program counter, mask and mask stack. The chips light up for the warp that is issuing and show how many of its lanes are on.',
  nerd: `${warps} warp${part.plural(warps)} per SM, a pc and a mask each${where}`,
});

const lanes: part.Describe = ({ lanes: count, where }) => ({
  title: 'Lane ALUs',
  plain:
    'The row of arithmetic units. Every lane does the same operation on its own data in the same cycle; the mask decides which of them take part.',
  nerd: `${count === undefined || count === 0 ? 'one ALU per lane' : `${count} lane${part.plural(count)} on the card`}${where}`,
});

const coal: part.Describe = ({ line, where }) => ({
  title: 'Coalescer',
  plain:
    'When the lanes load or store at once, it gathers their addresses into whole memory lines. Lanes that touch the same line share one access, so neighbouring addresses are cheap and scattered ones are slow.',
  nerd: `${line}-word lines | cost = distinct lines touched${where}`,
});

const arb: part.Describe = ({ banks, g, where }) => ({
  title: 'Bank arbiter',
  plain:
    'Sends each access to its memory bank and serves one address per bank per cycle. When two lanes want different words of the same bank they take turns, and the access takes extra cycles.',
  nerd: `one address per bank per cycle | ${banks ?? 'N'} banks${where}${g ? ` | ${g.stats.conflictCycles} conflict cycles this launch` : ''}`,
});

const banks: part.Describe = ({ banks: count, where }) => ({
  title: 'Memory banks',
  plain:
    'The banks of the card memory next to the lanes. Each serves one address per cycle; the lit segments are the addresses queued on it during a load or store.',
  nerd: `${count ?? 'N'} bank${part.plural(count)}${where} | word w lives in bank w % ${count ?? 'banks'}`,
});

const l1: part.Describe = ({ cfg, line, where }) => ({
  title: 'L1 cache',
  plain:
    'A small fast memory of recently used lines for one SM. A hit answers without going further; a miss goes on to the shared L2.',
  nerd: `${cfg && 'l1Lines' in cfg ? `${cfg.l1Lines} lines of ${line} words` : 'tags and lines'}${where}`,
});

const l2: part.Describe = ({ cfg, line, sms }) => ({
  title: 'L2 cache',
  plain:
    'A bigger cache shared by every SM. A line one SM fetched is already there for the other, and its misses go to the card memory one at a time.',
  nerd: cfg && 'l2Lines' in cfg ? `${cfg.l2Lines} lines of ${line} words | shared by ${sms} SMs` : 'shared by every SM',
});

const sm: part.Describe = (p) => ({
  title: `Streaming multiprocessor ${p.sm ?? p.n}`,
  plain:
    p.sms > 1
      ? "One of the card's compute cores: its own front end, warps, registers, lanes and path to memory. The SMs split the lanes of a launch between them and run side by side."
      : "The card's one compute core: its front end, warps, registers, lanes and path to memory. A bigger card has several of these side by side.",
  nerd: `${p.sms} SMs | ${p.warps} warps and ${p.lanes !== undefined && p.lanes !== 0 && p.sms !== 0 ? p.lanes / p.sms : 'N'} lanes each`,
});

export const DIE_PARTS: Record<string, part.Describe> = {
  fetch,
  decode,
  sched,
  warp,
  warps: warpChips,
  lanes,
  coal,
  arb,
  banks,
  l1,
  l2,
  sm,
};
