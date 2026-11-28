// The HUD status text: the bill and machine chips, save summaries and friendly errors (logic.ts).

import type { Snapshot } from '../../worker/game/game';
import { SAY } from '../../app/say';
import { specs } from './logicDeps';
import { fmtMoney, fmtTicks, percent } from './logicFormat';

// ---- HUD status text ----

export type ChipLevel = 'idle' | 'ok' | 'warn' | 'bad';

/**
 * The power bill's HUD chip: what is owed or running up, and when the next bill or the cut comes. Null without a bill.
 * Amber while a bill is unpaid, red once the wall is cut.
 */
export function billChip(s: Snapshot): { text: string; level: ChipLevel } | null {
  const b = s.bill;
  if (!b) {
    return null;
  }
  if (b.cut) {
    return { text: `CUT $${b.unpaid}`, level: 'bad' };
  }
  if (b.unpaid > 0) {
    return {
      text: `$${b.unpaid} due${b.cutTick === null ? '' : `, cut in ${fmtTicks(b.cutTick - s.baseTick)}`}`,
      level: 'warn',
    };
  }
  const next = b.nextTick === null ? '' : ` ${fmtTicks(b.nextTick - s.baseTick)}`;
  return { text: `$${b.accruedCost}${next}`, level: 'idle' };
}

/** Short machine status for the HUD chip. */
export function statusChip(s: Snapshot): { text: string; title: string; level: ChipLevel } {
  const c = baseChip(s);
  const q = s.pendingSwaps;
  if (q.length === 0) {
    return c;
  }
  const names = q.map((p) => s.inventory.find((i) => i.id === p.invId)?.name ?? 'the new part').join(', ');
  return {
    text: `${c.text} · swap next${q.length > 1 ? ` (${q.length})` : ''}`,
    title: `${c.title} ${names} ${q.length > 1 ? 'are' : 'is'} queued: the machine powers off, swaps ${q.length > 1 ? 'them' : 'it'} in and starts again the moment this job is done.`,
    level: 'warn',
  };
}

interface Chip {
  text: string;
  title: string;
  level: ChipLevel;
}

/** A dead board: the VRM burnt out. The chip names the fix (same-tier replacement, powered off), priced when the sim offers it. */
function burntChip(s: Snapshot): Chip {
  const same = s.purchases.find((p) => p.id === `board${s.boardTier}`);
  const name = specs.BOARD_TIERS[s.boardTier]?.name ?? 'board';
  let price = '';
  if (same) {
    price = s.sandbox ? ' (free)' : ` (${fmtMoney(same.price)})`;
  }
  return {
    text: 'Board dead: replace it',
    title: `The VRM burnt out, so the motherboard is dead. Power off and buy a ${name}${price} to replace it; your parts move over.`,
    level: 'bad',
  };
}

function haltedChip(s: Snapshot): Chip {
  if (s.haltReason === 'no-boot-media') {
    return {
      text: 'No boot media',
      title: 'The machine looked for a key at boot and found none. Plug a key in, then power off and on again.',
      level: 'warn',
    };
  }
  return {
    text: s.autoEject ? 'Job done' : 'Job done: remove key',
    title: s.autoEject
      ? 'The job is done and the machine has halted. The key pops out and pays by itself. Power off and on for the next job.'
      : 'The job is done and the machine has halted. Remove the key to get paid, then power off and on for the next job.',
    level: 'warn',
  };
}

function errorChip(s: Snapshot): Chip {
  if (s.postFailed) {
    return {
      text: `POST error: ${s.phaseReason ?? 'stopped'}`,
      title: `The self-test found a problem and the machine stopped: ${s.phaseReason ?? ''}. Power off, fix it, power on again.`,
      level: 'bad',
    };
  }
  return {
    text: `Error: ${s.phaseReason ?? 'stopped'}`,
    title: s.phaseReason ?? 'The machine stopped.',
    level: 'bad',
  };
}

/** The chip of each machine phase. */
const PHASE_CHIP: Record<Snapshot['phase'], (s: Snapshot) => Chip> = {
  off: (s) => ({ text: 'Off', title: s.noPowerReason ?? 'The machine is off.', level: 'idle' }),
  posting: () => ({ text: 'POST', title: 'Power-on self-test: the chipset checks the parts.', level: 'ok' }),
  mounting: (s) => ({
    text: `Checking drives ${percent(s.bootProgress / 0.4)}%`,
    title:
      'The OS scans every drive for errors before it boots. A full or dirty drive takes longer; a slow drive takes longer still.',
    level: 'ok',
  }),
  'waiting-for-key': () => ({ text: 'Waiting for key', title: 'Plug a client key into the USB port.', level: 'warn' }),
  halted: haltedChip,
  loading: () => ({ text: 'Loading', title: 'Copying the job from the key into memory.', level: 'ok' }),
  running: () => ({ text: 'Running', title: 'The processor is running the job.', level: 'ok' }),
  writing: () => ({ text: 'Writing', title: 'Writing the answer back onto the key.', level: 'ok' }),
  'done-remove-key': () => ({ text: 'Remove key', title: 'The job is done. Pull the key to get paid.', level: 'warn' }),
  error: errorChip,
  'booting-os': (s) => ({
    text: `Booting OS ${percent(s.bootProgress)}%`,
    title: 'Loading the OS from the drive. Boot time depends on the processor and the drive.',
    level: 'ok',
  }),
  'idle-os': (s) => ({
    text: 'OS idle',
    title: s.plugged
      ? 'The OS is up. Keys wait for it to take them.'
      : 'The OS is up and waiting for a key. Plug one into the USB port.',
    level: 'warn',
  }),
  ingesting: (s) => ({
    text: `Ingesting ${s.plugged?.label ?? ''}`.trim(),
    title:
      "The OS is copying the plugged key's job onto the drive and queueing it. Keep the key in until it is queued.",
    level: 'ok',
  }),
  'running-os': (s) => {
    const run = s.os?.queue.find((j) => j.state === 'running');
    return {
      text: run ? `Running ${run.label}` : 'Running job',
      title: 'The OS runs one queued job at a time. Keys wait in its queue until their turn.',
      level: 'ok',
    };
  },
  flashing: (s) => ({
    text: `Flashing ${s.plugged?.label ?? ''}`.trim(),
    title: 'Writing the finished result onto the plugged key. Keep it in until it lands.',
    level: 'ok',
  }),
};

function baseChip(s: Snapshot): Chip {
  if (s.board?.burnt) {
    return burntChip(s);
  }
  if (s.power.tripped) {
    return { text: 'Tripped', title: 'The power supply tripped. Power cycle it from the power button.', level: 'bad' };
  }
  return PHASE_CHIP[s.phase](s);
}

/** Whether a phase is the OS doing work right now (its chip pulses; the pulse stops while the game is paused). */
export const isOsActivity = (phase: Snapshot['phase']): boolean =>
  phase === 'booting-os' || phase === 'ingesting' || phase === 'running-os' || phase === 'flashing';

/** How long ago, in the player's words: "just now", "5 min ago", "3 h ago", "2 days ago". */
export function fmtAgo(ms: number): string {
  const m = Math.floor(Math.max(0, ms) / 60_000);
  if (m < 1) {
    return 'just now';
  }
  if (m < 60) {
    return `${m} min ago`;
  }
  const h = Math.floor(m / 60);
  if (h < 24) {
    return `${h} h ago`;
  }
  const d = Math.floor(h / 24);
  return `${d} day${d === 1 ? '' : 's'} ago`;
}

/**
 * What a saved game is, in the menu's words: its level (a campaign) or "Sandbox", and when it was saved ("Level 3 · 5 min ago").
 * `at` is when it was saved (ms), if it is known; an older save with no level shows its money.
 */
export function saveSummary(
  save: { sandbox?: boolean; level?: number; money: number },
  at: number | null,
  now: number,
): string {
  const level = (save.level ?? 0) === 0 ? fmtMoney(save.money) : `Level ${save.level}`;
  const what = save.sandbox === true ? 'Sandbox' : level;
  return at === null ? what : `${what} · ${fmtAgo(now - at)}`;
}

/**
 * The sim refuses out-of-order actions with "<call>: <reason>". Show just the reason, as a plain sentence.
 */
export function friendlyError(message: string): string {
  // a message the app wrote for the player (a bad file, a game that would not start) is already plain: shown as it is
  if (message.startsWith(SAY)) {
    return message.slice(SAY.length);
  }
  const m = /^[a-zA-Z]+: (?<reason>.*)$/u.exec(message);
  const reason = (m?.[1] ?? message).trim();
  return `Not now: ${reason.charAt(0).toUpperCase()}${reason.slice(1)}${/[.!?]$/u.test(reason) ? '' : '.'}`;
}
