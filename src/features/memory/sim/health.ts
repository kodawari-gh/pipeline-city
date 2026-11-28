// The health panel's checks: what should always hold while the OS runs, and the session's trouble so far. `health` is a `Game` method
// (memory.ts exports it, see game.ts).

import { JobState } from '@/core/sim/memmap';
import { FMAP, FRAME_END, FRAME_FIRST, RESERVED_FRAME } from '../../os/sim';
import type { Game } from '@/worker/game/game';
import type { KernelJob } from '@/worker/game/internal';
import type { HealthItem } from '@/worker/game/types';

interface FrameUse {
  used: number;
  /** Frames owned by a job that is neither running nor queued. */
  leaked: number;
  reserved: number;
}

/** The kernel's frame map, counted. */
function frameUse(game: Game, jobs: KernelJob[]): FrameUse {
  const { bus } = game.machine;
  const use = { used: 0, leaked: 0, reserved: 0 };
  for (let f = FRAME_FIRST; f < FRAME_END; f++) {
    const w = bus.load32(FMAP + 4 * f);
    if (w === 0) {
      continue;
    }
    if (w === RESERVED_FRAME) {
      use.reserved++;
      continue;
    }
    use.used++;
    const j = jobs.find((x) => x.slot === (w & 255) - 1);
    if (!j || (j.state !== JobState.Running && j.state !== JobState.Queued)) {
      use.leaked++;
    }
  }
  return use;
}

/** The checks of the preemptive OS. A line when none fails says how busy it is. */
function kernelChecks(game: Game): HealthItem[] {
  const out: HealthItem[] = [];
  const jobs = game.kernelJobs();
  const running = jobs.filter((j) => j.state === JobState.Running).length;
  const { used, leaked, reserved } = frameUse(game, jobs);
  game.leakSeen = leaked > 0 ? game.leakSeen + 1 : 0;
  game.timerSeen = running > 0 && game.machine.timer.interval === 0 ? game.timerSeen + 1 : 0;
  if (game.leakSeen >= 3) {
    out.push({
      level: 'bad',
      text: `${leaked} frames are owned by a job that is not running: the kernel did not give them back`,
    });
  }
  if (game.timerSeen >= 3) {
    out.push({ level: 'bad', text: 'programs are running but the timer is off: none will be preempted' });
  }
  const free = FRAME_END - FRAME_FIRST - reserved - used;
  if (free < 16) {
    out.push({ level: 'warn', text: `only ${free} free frames: a new program may have to wait` });
  }
  if (out.length === 0) {
    out.push({
      level: 'ok',
      text: `${used} of ${FRAME_END - FRAME_FIRST - reserved} frames in use, ${running} running, ${game.machine.timer.fired} timer interrupts`,
    });
  }
  return out;
}

/** What has gone wrong this session. */
function sessionTrouble({ faults, bitFlips, eccCorrected }: Game): HealthItem[] {
  const out: HealthItem[] = [];
  if (faults > 0) {
    out.push({ level: 'warn', text: `${faults} job${faults === 1 ? '' : 's'} killed by the OS this session` });
  }
  if (bitFlips > 0) {
    out.push({ level: 'warn', text: `${bitFlips} bit flip${bitFlips === 1 ? '' : 's'} in memory (no ECC)` });
  }
  if (eccCorrected > 0) {
    out.push({ level: 'ok', text: `ECC corrected ${eccCorrected} flipped bit${eccCorrected === 1 ? '' : 's'}` });
  }
  return out;
}

/**
 * Checks that should always hold while the OS runs, and the session's trouble so far. A check has to fail on several snapshots in a row before it
 * is reported (the kernel is mid-update at some instants), so a line here means something is really wrong.
 */
export function health(this: Game): HealthItem[] {
  const tier = this.os?.spec.tier ?? 0;
  const kernelUp = this.powered && this.pch.osMode && !this.postError && tier >= 3;
  return [...(kernelUp ? kernelChecks(this) : []), ...sessionTrouble(this)];
}
