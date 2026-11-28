// Game feature: the operating system's jobs. The kernel's job table, read and written straight in RAM, and the spooled
// jobs. Every export is a `Game` method (see game.ts; `os.ts` hands them on).

import { JobState, KSLOT, KSLOT_BYTES, NET_KEY, NICA, NICK, PCH_RESULT_WORDS } from '@/core/sim/memmap';
import { must } from '../../cpu/sim/must';
import * as osSim from '.';
import type { Game } from '@/worker/game/game';
import type { KernelJob } from '@/worker/game/internal';

/** The kernel's job table, read straight from RAM (empty unless the kernel is up). */
export function kernelJobs(this: Game): KernelJob[] {
  if (!this.powered || !this.pch.osMode || this.postError) {
    return [];
  }
  const { bus } = this.machine;
  const out: KernelJob[] = [];
  const tab = osSim.jobTableFor(must(this.os, 'installed OS').spec.tier);
  for (let i = 0; i < tab.slots; i++) {
    const at = tab.base + i * KSLOT_BYTES;
    const state = bus.load32(at + KSLOT.STATE);
    if (state === JobState.Free) {
      continue;
    }
    const key = bus.load32(at + KSLOT.KEY) >>> 0; // a job that came over the network has the top bit set (the NIC driver): `key` is the id without it
    out.push({
      slot: i,
      state,
      key: (key & ~NET_KEY) >>> 0,
      net: (key & NET_KEY) !== 0,
      len: bus.load32(at + KSLOT.LEN),
      seq: bus.load32(at + KSLOT.SEQ),
    });
  }
  return out;
}

/** The result text the kernel kept in job slot `slot` (up to the first NUL). */
export function kernelResult(this: Game, slot: number): string {
  const { bus } = this.machine;
  const { base } = osSim.jobTableFor(must(this.os, 'installed OS').spec.tier);
  let s = '';
  for (let i = 0; i < PCH_RESULT_WORDS * 4; i++) {
    const b = bus.load8(base + slot * KSLOT_BYTES + KSLOT.RESULT + i);
    if (b === 0) {
      break;
    }
    s += String.fromCodePoint(b);
  }
  return s.trimEnd();
}

export function freeKernelSlot(this: Game, keyId: number): void {
  const { bus } = this.machine;
  for (const j of this.kernelJobs()) {
    if (j.key !== keyId) {
      continue;
    }
    const { base } = osSim.jobTableFor(must(this.os, 'installed OS').spec.tier);
    bus.store32(base + j.slot * KSLOT_BYTES + KSLOT.STATE, JobState.Free);
    if (j.net) {
      bus.store32(NICA + NICK.JOBS, Math.max(0, bus.load32(NICA + NICK.JOBS) - 1)); // the NIC driver counts the network jobs in the table
    }
  }
}

/** The OS is gone: its spooled jobs go back to the offers unserved. */
export function returnSpool(this: Game): void {
  for (const k of this.spool) {
    this.offersQ.giveBack(k);
  }
  this.spool = [];
}
