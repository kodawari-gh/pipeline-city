// The benchmark's drive test (`pcbench.ts`): it drives the OS drive's port directly. Pure TS, no DOM.

import type { Game } from '@/worker/game/game';
import { BLOCK_BYTES, STORAGE_REG } from '@/core/sim/memmap';

/** The storage plan: sequential blocks from 0, then scattered blocks (stride 37 blocks apart). */
const STORAGE_SEQ = 64,
  STORAGE_SCATTER = 64,
  STORAGE_STRIDE = 37;

/** Bytes per second of the storage plan on the OS drive (or the first drive), timed by the port's own clock. */
export function storageRate(g: Game): { rate: number; seconds: number; slowed?: string } | { note: string } {
  const port = g.osPort() ?? g.ports.find((p) => p.media !== null) ?? null;
  if (!port?.media) {
    return { note: 'No drive is attached' };
  }
  const { clock } = g.machine;
  const rate = clock.getRate(port.name);
  if (rate.mul <= 0) {
    return { note: "The drive's clock is stopped" };
  }
  const { blocks } = port.media;
  const plan: number[] = [];
  for (let i = 0; i < STORAGE_SEQ; i++) {
    plan.push(i % blocks);
  }
  for (let i = 0; i < STORAGE_SCATTER; i++) {
    plan.push((i * STORAGE_STRIDE) % blocks);
  }
  const before = clock.ticks(port.name);
  for (const lba of plan) {
    for (let k = 0; k < 4; k++) {
      port.write(STORAGE_REG.LBA + k, (lba >>> (8 * k)) & 0xff);
    }
    port.write(STORAGE_REG.CMD, 1); // 1 = read block LBA into the buffer
    for (let guard = 0; port.isBusy && guard < 1_000_000; guard++) {
      clock.advance(1);
    }
    if (port.isBusy) {
      return { note: 'The drive did not answer' };
    }
  }
  const domainTicks = clock.ticks(port.name) - before;
  const seconds = (domainTicks * rate.div) / rate.mul; // domain ticks per base tick = mul / div; one base tick = 1 s
  return { rate: (plan.length * BLOCK_BYTES) / Math.max(1e-9, seconds), seconds: Math.max(1, Math.round(seconds)) };
}
