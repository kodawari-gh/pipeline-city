import { getSpec } from '@/features/board/sim/specs';
import type { OsJobSnap, OsSnap } from '@/worker/game/types';
import type { Snapshot } from '@/worker/protocol';
import { memoryTable, sizeText } from '@/features/memory/render/ramlayout';

// What the graphics display's dashboard shows, as a pure function of the snapshot (the pixi side is screenview.ts).
// Only numbers the sim really has: there is no per-process CPU split (one program runs at a time per context and the
// counters are the engine's, not a program's), so the process table shows state, memory and time, and the CPU rows are the machine's.

// the GPU's frame (the graphics display with its cable on a card)
export { FRAME_COLS, FRAME_HOLD, frameColor, frameModel, holdFrame, pictureOf } from './framemodel';
export type { FrameHold, FrameModel } from './framemodel';

export type Tone = 'ok' | 'warn' | 'bad' | 'dim';

interface DashBar {
  label: string;
  text: string;
  frac: number;
  tone: Tone;
  mark?: number | undefined;
}
interface DashProc {
  pid: string;
  name: string;
  state: string;
  mem: string;
  time: string;
  tone: 'run' | 'wait' | 'done';
}
/** A stacked bar: the parts in order, each a fraction of the whole. */
interface DashStack {
  label: string;
  text: string;
  parts: { frac: number; tone: 'sys' | 'proc' | 'free' }[];
}

export interface DashModel {
  title: string;
  status: string;
  sub: string;
  bars: DashBar[];
  mem: DashStack | null;
  /** Retired instructions per cycle over the last samples, oldest first (the sparkline). */
  ipc: number[];
  ipcText: string;
  net: string;
  procs: DashProc[];
  more: number;
  prompt: string;
  promptTone: 'ok' | 'warn' | 'dim';
}

/** What the view remembers between snapshots. */
export interface DashCtx {
  upTick: number | null;
  ipc: number[];
  /** When each key's program was first seen running (base tick). */
  started: ReadonlyMap<number, number>;
  /** The GPU's frame is up under the process table: fewer rows fit. */
  compact?: boolean;
}

export const IPC_SAMPLES = 48;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** Instructions per cycle between two counter readings (null when no cycles passed or the counters restarted). */
export function ipcBetween(prev: Record<string, number> | null, cur: Record<string, number>): number | null {
  if (!prev) {
    return null;
  }
  const dc = (cur['cycles'] ?? 0) - (prev['cycles'] ?? 0),
    dr = (cur['retired'] ?? 0) - (prev['retired'] ?? 0);
  return dc > 0 && dr >= 0 ? dr / dc : null;
}

/** `mm:ss` of a tick count (a base tick is a second). */
export const clock = (ticks: number): string =>
  `${String(Math.floor(ticks / 60)).padStart(2, '0')}:${String(Math.floor(ticks % 60)).padStart(2, '0')}`;

const levelTone = (bad: boolean, warn: boolean): Tone => {
  if (bad) {
    return 'bad';
  }
  return warn ? 'warn' : 'ok';
};

const tempTone = (t: number, thr?: number, bad?: number): Tone =>
  levelTone(bad !== undefined && t >= bad, thr !== undefined && t >= thr);

const PHASE_STATUS: Partial<Record<Snapshot['phase'], string>> = {
  'idle-os': 'READY',
  ingesting: 'INGEST',
  'running-os': 'RUNNING',
  flashing: 'FLASHING',
};

type Device = Snapshot['devices'][number];
type MemTable = ReturnType<typeof memoryTable>;

function clockBar(cpu: Device, c: NonNullable<Snapshot['cpuClock']>): DashBar {
  const span = c.max - c.min || 1;
  return {
    label: 'CLOCK',
    text: cpu.burnt ? 'BURNT' : `${cpu.effectiveClock.toFixed(2)}x`,
    frac: clamp01((cpu.effectiveClock - c.min) / span),
    tone: levelTone(cpu.burnt, cpu.throttle < 1),
  };
}

function tempBar(cpu: Device): DashBar {
  const th = getSpec(cpu.spec)?.thermal;
  return {
    label: 'TEMP',
    text: `${cpu.tempC.toFixed(0)} C`,
    frac: clamp01(cpu.tempC / (th?.damageC ?? 100)),
    tone: tempTone(cpu.tempC, th?.throttleC, th?.unstableC),
    mark: th ? th.throttleC / th.damageC : undefined,
  };
}

function powerBar(p: Snapshot['power']): DashBar {
  return {
    label: 'POWER',
    text: `${p.totalW.toFixed(0)}/${p.budgetW.toFixed(0)} W`,
    frac: clamp01(p.totalW / Math.max(1, p.budgetW)),
    tone: levelTone(p.tripped || p.totalW > p.budgetW, p.totalW > 0.85 * p.budgetW),
  };
}

/** The OS's disk, else the one in the OS's slot. */
function diskBar(s: Snapshot, os: OsSnap): DashBar | null {
  const disk = s.storage?.find((x) => x.hasOs) ?? s.storage?.find((x) => x.slot === os.slot);
  if (!disk || disk.capacityBytes <= 0) {
    return null;
  }
  const f = clamp01(disk.usedBytes / disk.capacityBytes);
  return {
    label: `DISK ${disk.slot.toUpperCase()}`,
    text: `${Math.round(disk.usedBytes / 1024)}K/${Math.round(disk.capacityBytes / 1024)}K`,
    frac: f,
    tone: levelTone(f > 0.95, f > 0.8),
  };
}

function gauges(s: Snapshot, os: OsSnap): DashBar[] {
  const bars: DashBar[] = [];
  const cpu = s.devices.find((d) => d.kind === 'cpu');
  if (cpu && s.cpuClock) {
    bars.push(clockBar(cpu, s.cpuClock));
  }
  if (cpu) {
    bars.push(tempBar(cpu));
  }
  bars.push(powerBar(s.power));
  const disk = diskBar(s, os);
  if (disk) {
    bars.push(disk);
  }
  return bars;
}

function memStack(mt: MemTable | null): DashStack | null {
  if (!mt || mt.total <= 0) {
    return null;
  }
  return {
    label: 'MEM',
    text: `${sizeText(mt.total)}  SYS ${sizeText(mt.sys)}  FREE ${sizeText(mt.free)}`,
    parts: [
      { frac: mt.sys / mt.total, tone: 'sys' },
      { frac: mt.procs.reduce((a, p) => a + p.bytes, 0) / mt.total, tone: 'proc' },
      { frac: mt.free / mt.total, tone: 'free' },
    ],
  };
}

/** The sparkline's caption: the last IPC sample, then the TLB's counters on an OS that uses the MMU. */
function ipcLine(s: Snapshot, os: OsSnap, ipc: number[]): string {
  const last = ipc.at(-1);
  const head = last === undefined ? 'IPC --' : `IPC ${last.toFixed(2)}`;
  const vm = s.mmu && (os.tier ?? 1) >= 2 ? s.mmu : null;
  if (!vm) {
    return head;
  }
  const all = vm.hits + vm.misses;
  return `${head}   TLB HIT ${all ? Math.round((100 * vm.hits) / all) : 100}%   FAULTS ${vm.faults}`;
}

function netLine(n: Snapshot['net'] | undefined): string {
  if (!n) {
    return 'NET --';
  }
  if (n.state !== 'link-up' && n.state !== 'saturated') {
    return `NET ${n.state.toUpperCase().replace('-', ' ')}`;
  }
  return `NET ${n.state === 'saturated' ? 'SATURATED' : 'UP'}  ${n.bandwidth.downMbps.toFixed(0)}/${n.bandwidth.upMbps.toFixed(0)} Mbps  ${n.transfers.length} XFER`;
}

/** The process table's order: running programs first, then the queue in order, then the results. */
const jobOrder = (q: OsJobSnap[]): OsJobSnap[] => [
  ...q.filter((j) => j.state === 'running'),
  ...q.filter((j) => j.state === 'queued').toSorted((a, b) => a.ahead - b.ahead),
  ...q.filter((j) => j.state === 'result'),
];

function procState(j: OsJobSnap): Pick<DashProc, 'state' | 'tone'> {
  if (j.state === 'running') {
    return { state: 'RUN', tone: 'run' };
  }
  if (j.state === 'result') {
    return { state: 'DONE', tone: 'done' };
  }
  return { state: j.ahead <= 0 ? 'NEXT' : `+${j.ahead}`, tone: 'wait' };
}

/** The rows in order; the memory column is the image plus what the program claimed. */
function procRows(order: OsJobSnap[], mt: MemTable | null, now: { tick: number; ctx: DashCtx }): DashProc[] {
  const alone = order.filter((j) => j.state === 'running').length === 1; // a single-program OS does not tag its regions with the key
  return order.map((j) => {
    const p = mt?.procs.find((x) => x.owner === j.keyId) ?? (alone && j.state === 'running' ? mt?.procs[0] : undefined);
    const t0 = now.ctx.started.get(j.keyId);
    const { state, tone } = procState(j);
    return {
      pid: String(j.keyId),
      name: j.label,
      state,
      mem: p ? `${sizeText(p.image)}+${sizeText(p.claimed)}` : '',
      time: j.state === 'running' && t0 !== undefined ? clock(Math.max(0, now.tick - t0)) : '',
      tone,
    };
  });
}

type Prompt = Pick<DashModel, 'prompt' | 'promptTone'>;

/** What the user should do with the keys now; `jobs` is the whole process table. */
function promptOf(s: Snapshot, jobs: OsJobSnap[]): Prompt {
  if (s.phase === 'ingesting') {
    return { prompt: `INGESTING KEY ${s.plugged?.label ?? ''}`, promptTone: 'dim' };
  }
  if (s.phase === 'flashing') {
    return { prompt: `WRITING RESULT ${s.plugged?.label ?? ''}`, promptTone: 'warn' };
  }
  if (s.keyActivity === 'done' && s.plugged) {
    return { prompt: `REMOVE KEY ${s.plugged.label}`, promptTone: 'ok' };
  }
  const ready = jobs.filter((j) => j.state === 'result');
  const [first] = ready;
  if (first) {
    const others = ready.length > 1 ? ` (+${ready.length - 1})` : '';
    return { prompt: `PLUG KEY ${first.label} TO COLLECT${others}`, promptTone: 'warn' };
  }
  return { prompt: jobs.length === 0 ? 'IDLE  insert a key' : '', promptTone: 'dim' };
}

/** The line under the title: uptime, programs the OS runs at once, and the queue's fill. */
function subLine(os: OsSnap, up: number | null, queued: number): string {
  return `UP ${up === null ? '--:--' : clock(up)}   PROG ${os.programSlots ?? 1}   QUEUE ${queued}/${os.queueSlots ?? '?'}`;
}

export function dashModel(s: Snapshot, ctx: DashCtx): DashModel | null {
  const { os } = s;
  if (!os) {
    return null;
  }
  const q = os.queue ?? [];
  const up = ctx.upTick === null ? null : Math.max(0, s.baseTick - ctx.upTick);
  const mt = s.ram ? memoryTable(s.ram.regions, s.ram.bytes) : null;
  const order = jobOrder(q);
  const rows = procRows(order, mt, { tick: s.baseTick, ctx });
  const shown = ctx.compact === true ? 3 : 8;

  return {
    title: `${(os.name ?? 'OS').toUpperCase().slice(0, 28)} T${os.tier ?? 1}`,
    status: PHASE_STATUS[s.phase] ?? 'BOOTING',
    sub: subLine(os, up, q.length),
    bars: gauges(s, os),
    mem: memStack(mt),
    ipc: ctx.ipc,
    ipcText: ipcLine(s, os, ctx.ipc),
    net: netLine(s.net),
    procs: rows.slice(0, shown),
    more: Math.max(0, rows.length - shown),
    ...promptOf(s, order),
  };
}

/** A stable text of everything the view draws, so it repaints only when this changes. */
export const dashSig = (m: DashModel): string => JSON.stringify(m);
