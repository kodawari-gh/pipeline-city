// The script of one drive command (pure, no Pixi): the steps the drive really takes, in order, with their times, and what can be read from a running
// script (the step, the head's track, the turn left). `diskplayer.ts` plays the scripts; the header there lists the steps of each drive.

import type { StorageCmd } from '../sim/storage';
import type { DiskPlan } from './diskfloor';
import { CELL_BLOCKS, headTrack, platterCell } from './diskplan';
import type { DriveKind } from './drives';
import type { Script, Step, StepKind } from './steps';

/** A drive: its tier and its floor plan. */
export interface Drive {
  kind: DriveKind;
  plan: DiskPlan;
}

/** What a script starts from: the track the arm is on, and the size of the drive. */
interface From {
  track: number;
  totalBlocks: number;
}

/** A step before its time is known: `weight` is its share of the total. */
interface Part {
  kind: StepKind;
  label: string;
  weight: number;
  links?: Step['links'];
  blocks?: string[];
  data?: boolean;
}

/** The parts of a command, the time they share, the die and the track they end on. */
interface Timing {
  parts: Part[];
  total: number;
  die: number;
  toTrack: number;
}

/** The move of a hard disk's arm: whether it moves, to which track, and the seek's share of the command's time. */
interface Seek {
  move: boolean;
  toTrack: number;
  seekShare: number;
}

/** The die that holds capacity cell `cell`, and the cell's place in it. */
export function dieOf(plan: DiskPlan, cell: number): { die: number; k: number } {
  const i = plan.dies.findIndex((d) => cell >= d.slice.first && cell < d.slice.first + d.slice.count);
  const die = Math.max(0, i);
  return { die, k: Math.max(0, cell - (plan.dies[die]?.slice.first ?? 0)) };
}

/** The links from the controller to die `i`: one channel on the SATA SSD, a channel and, for the lower row, its stub on the NVMe. */
export function channelOf(kind: DriveKind, i: number): string[] {
  if (kind === 'ssd-nvme') {
    return i >= 4 ? [`ch${i - 4}`, `ch${i - 4}b`] : [`ch${i}`];
  }
  return [`ch${i}`];
}

const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));

/** The share of a hard disk command that does not depend on the seek. */
const FIXED = 0.34;

/** The start of a hard disk command: the command, the servo's plan, the seek (only when the arm moves) and the turn of the platter. */
function platterApproach(cmd: StorageCmd, { move, toTrack, seekShare }: Seek): Part[] {
  const write = cmd.op === 'w';
  const seek: Part = {
    kind: 'seek',
    label: `the arm seeks to track ${toTrack + 1}`,
    weight: (1 - FIXED) * seekShare + 0.04,
  };
  return [
    {
      kind: 'cmd',
      label: `${write ? 'write' : 'read'} block ${cmd.lba}: the command reaches the controller`,
      weight: 0.1,
      links: [{ id: 'iface-ctrl', rev: false }],
      blocks: ['iface', 'ctrl'],
      data: write,
    },
    { kind: 'lookup', label: 'the servo plans the move', weight: 0.06, blocks: ['ctrl'] },
    ...(move ? [seek] : []),
    { kind: 'rotate', label: 'the platter turns the sector under the head', weight: move ? 0.1 : 0.14 },
  ];
}

/** The end of a hard disk command: the head works on the sector, then the controller answers the host. */
function platterAccess(write: boolean, seekShare: number): Part[] {
  return [
    {
      kind: 'media',
      label: write ? 'the head writes the sector' : 'the head reads the sector',
      weight: (1 - FIXED) * (1 - seekShare) * 0.7 + 0.06,
      links: [{ id: 'ctrl-pre', rev: !write }],
      blocks: ['pre'],
      data: true,
    },
    {
      kind: 'return',
      label: write ? 'the controller reports it is done' : 'the data goes back to the host',
      weight: 0.14,
      links: [{ id: 'iface-ctrl', rev: true }],
      blocks: ['ctrl', 'iface'],
      data: !write,
    },
  ];
}

/** A hard disk command. The seek takes the share of the time the sim's seek ticks are of the command's ticks. */
function platterTiming(cmd: StorageCmd, tracks: number, from: From): Timing {
  const toTrack = headTrack(cmd.lba, from.totalBlocks, tracks);
  const move = Math.abs(toTrack - from.track) > 0 || cmd.seek > 0;
  const ticks = Math.max(1, cmd.seek + cmd.xfer),
    seekShare = cmd.seek / ticks;
  return {
    parts: [...platterApproach(cmd, { move, toTrack, seekShare }), ...platterAccess(cmd.op === 'w', seekShare)],
    total: clamp(ticks * 7, 600, 2600),
    die: 0,
    toTrack,
  };
}

/** The way in on a flash drive: the command, the map, then the channel down to the die. */
function flashOut(kind: DriveKind, cmd: StorageCmd, die: number): Part[] {
  const write = cmd.op === 'w',
    nvme = kind === 'ssd-nvme';
  const queued = nvme ? [{ id: 'queue-ctrl', rev: false }] : [];
  return [
    {
      kind: 'cmd',
      label: `${write ? 'write' : 'read'} block ${cmd.lba}: the command reaches the controller`,
      weight: 0.13,
      links: [...queued, { id: 'iface-ctrl', rev: false }],
      blocks: nvme ? ['queue', 'iface', 'ctrl'] : ['iface', 'ctrl'],
      data: write,
    },
    {
      kind: 'lookup',
      label: write ? 'the map picks a free page; the data waits in the cache' : 'the map finds where the block lives',
      weight: 0.13,
      links: [{ id: 'ctrl-cache', rev: !write }],
      blocks: ['ctrl', 'cache'],
      data: write,
    },
    {
      kind: 'send',
      label: write
        ? `the data goes down the channel to NAND ${die}`
        : `the address goes down the channel to NAND ${die}`,
      weight: 0.12,
      links: channelOf(kind, die).map((id) => ({ id, rev: false })),
      blocks: ['ctrl', `nand${die}`],
      data: write,
    },
  ];
}

/** The work of the die and the way back: up the channel, then out to the host. */
function flashBack(kind: DriveKind, write: boolean, die: number): Part[] {
  const nand = `nand${die}`;
  return [
    {
      kind: 'array',
      label: write ? `NAND ${die} programs the page` : `NAND ${die} senses the page`,
      weight: 0.32,
      blocks: [nand],
    },
    {
      kind: 'return',
      label: write ? 'the status comes back' : 'the data comes up the channel',
      weight: 0.15,
      links: channelOf(kind, die).map((id) => ({ id, rev: true })),
      blocks: [nand, 'ctrl'],
      data: !write,
    },
    {
      kind: 'status',
      label: write ? 'the host is told it is done' : 'the data goes out to the host',
      weight: 0.15,
      links: [{ id: 'iface-ctrl', rev: true }],
      blocks: ['ctrl', 'iface'],
      data: !write,
    },
  ];
}

/** A flash command. */
function flashTiming({ kind, plan }: Drive, cmd: StorageCmd, from: From): Timing {
  const { die } = dieOf(plan, Math.floor(cmd.lba / CELL_BLOCKS));
  return {
    parts: [...flashOut(kind, cmd, die), ...flashBack(kind, cmd.op === 'w', die)],
    total: clamp(Math.max(1, cmd.xfer) * 14, 700, 1800),
    die,
    toTrack: from.track,
  };
}

/** The parts with their times: they fill `total` in the share of their weights. A part with weight 0 is left out. */
function timed(parts: readonly Part[], total: number): Step[] {
  const used = parts.filter((x) => x.weight > 0);
  const sum = used.reduce((n, x) => n + x.weight, 0);
  let at = 0;
  return used.map(({ kind, label, weight, links = [], blocks = [], data = false }) => {
    const dur = (weight / sum) * total;
    const step: Step = { kind, label, links, blocks, data, at, dur };
    at += dur;
    return step;
  });
}

/** The steps for one command, with times in ms. */
export function scriptFor(drive: Drive, cmd: StorageCmd, from: From): Script {
  const { platter } = drive.plan;
  const { parts, total, die, toTrack } = platter
    ? platterTiming(cmd, platter.tracks, from)
    : flashTiming(drive, cmd, from);
  const cell = Math.floor(cmd.lba / CELL_BLOCKS);
  return { cmd, steps: timed(parts, total), total, die, cell, fromTrack: from.track, toTrack };
}

/** The step running at `t` ms into a script (the last one once it is over), and how far through it (0..1). */
export function stepAt(s: Script, t: number): { step: Step; p: number } {
  // oxlint-disable-next-line typescript/no-non-null-assertion -- every script has a step: its parts have weights above 0
  const st = s.steps.findLast((x) => t >= x.at) ?? s.steps[0]!;
  return { step: st, p: clamp((t - st.at) / Math.max(1, st.dur), 0, 1) };
}

const ease = (p: number): number => p * p * (3 - 2 * p);

/** The head track at `t` ms: it holds the old track until the seek, glides over it (a smooth start and stop), and holds the new one. */
export function trackAt(s: Script, t: number): number {
  const seek = s.steps.find((x) => x.kind === 'seek');
  if (!seek) {
    return s.toTrack;
  }
  return s.fromTrack + (s.toTrack - s.fromTrack) * ease(clamp((t - seek.at) / seek.dur, 0, 1));
}

/** Where the sector under the head is on its ring, as the share of a turn the platter still has to turn (1 = a whole turn ahead, 0 = it is there). */
export const turnLeft = (s: Script, t: number): number => {
  const r = s.steps.find((x) => x.kind === 'rotate');
  return r ? 1 - ease(clamp((t - r.at) / r.dur, 0, 1)) : 0;
};

/** The platter cell of the command (track and sector), for the highlight. */
export const platterTarget = (plan: DiskPlan, s: Script): { track: number; sector: number } | null =>
  plan.platter ? platterCell(s.cell, plan.platter.sectors) : null;
