// Block storage as a memory-mapped device. A StoragePort is a fixed bus window per storage slot (sata0, sata1, m20);
// the game attaches a Disk (the "media", disk.ts) when a storage part is installed in that slot. The port runs in its
// own clock domain (named after the slot): a command takes `latencyTicks` (skipped when it continues right after the
// previous block, e.g. a sequential read) plus `blockTicks` to move one block, and the CPU polls STATUS.busy. Registers
// and the buffer window are in src/sim/isa/memmap.ts; see docs/BOARD.md.

import { BLOCK_BYTES, STORAGE_BASE, STORAGE_BUF, STORAGE_REG, STORAGE_STRIDE, StorageStatus } from '@/core/sim/memmap';
import type { Rate } from '@/core/sim/hw/clock';
import type { Device } from '@/core/sim/hw/device';
import type { Disk } from './disk';

export { Disk } from './disk';
export type { DiskMediaState } from './disk';

/** One command the port ran, for the art to replay (docs/render/live.md, the drive views): what, where, and what it cost. */
export interface StorageCmd {
  /** Counts up for ever: the view replays the commands it has not seen. */
  seq: number;
  op: 'r' | 'w';
  lba: number;
  /** Ticks of seek (0 when the block follows the last one) and of transfer. */
  seek: number;
  xfer: number;
  /** Requests waiting at the drive when it started. */
  queued: number;
}

/** Commands the port keeps for the art. */
const CMD_LOG = 16;

export class StoragePort implements Device {
  readonly size = STORAGE_STRIDE;
  readonly base: number;
  /** Starts stopped; the game sets the rate from the installed part's (throttled) clock. */
  readonly clock: Rate = { mul: 0, div: 1 };
  media: Disk | null = null;

  private readonly regs = new Uint8Array(16);
  private readonly buf = new Uint8Array(BLOCK_BYTES);
  private readonly latch = new Uint8Array(BLOCK_BYTES);
  private busy = 0;
  private cmd = 0;
  private error = false;
  private lastLba = -2;
  /** Where the head rests (the last block moved). */
  private head = 0;
  private readonly log: StorageCmd[] = [];
  private seq = 0;
  /** Set by every command, cleared by `takeActivity` (the game reads it for the thermal load and the LED). */
  active = false;

  constructor(
    readonly name: string,
    index: number,
  ) {
    this.base = STORAGE_BASE + index * STORAGE_STRIDE;
  }

  /** Attach (or remove) the drive. Forgets any command in flight. */
  attach(media: Disk | null): void {
    if (media === this.media) {
      return;
    }
    this.cutPower();
    this.media = media;
    this.reset();
  }

  /** The power went (or the drive dropped off the bus) with a write in flight: the torn write leaves the drive `dirty`. */
  cutPower(): void {
    if (this.busy > 0 && this.cmd === 2 && this.media?.mount === 'clean') {
      this.media.mount = 'dirty';
    }
  }

  /** Power-on reset: no command in flight, head position forgotten. */
  reset(): void {
    this.busy = 0;
    this.cmd = 0;
    this.error = false;
    this.lastLba = -2;
    this.head = 0;
    this.regs.fill(0);
    this.buf.fill(0);
  }

  get isBusy(): boolean {
    return this.busy > 0;
  }

  /** The last commands, oldest first. */
  get cmds(): readonly StorageCmd[] {
    return this.log;
  }

  /** The block the head rests on (the last block a command moved). */
  get headLba(): number {
    return this.head;
  }

  /** Requests ahead of a new one: the ones queued at the drive plus the command on the bus. */
  queueLoad(): number {
    return (this.media?.queued ?? 0) + (this.busy > 0 ? 1 : 0);
  }

  private reg(i: number): number {
    return this.regs[i] ?? 0;
  }

  private get lba(): number {
    // (the top byte is the kernel's drive tag for a spool block, not part of the address)
    return this.reg(STORAGE_REG.LBA) | (this.reg(STORAGE_REG.LBA + 1) << 8) | (this.reg(STORAGE_REG.LBA + 2) << 16);
  }

  read(off: number): number {
    if (off >= STORAGE_BUF) {
      return off < STORAGE_BUF + BLOCK_BYTES ? (this.buf[off - STORAGE_BUF] ?? 0) : 0;
    }
    const reg = off & ~3;
    let w: number;
    switch (reg) {
      case STORAGE_REG.STATUS: {
        w =
          (this.busy > 0 ? StorageStatus.Busy : 0) |
          (this.error ? StorageStatus.Error : 0) |
          (this.media ? StorageStatus.Present : 0);
        break;
      }
      case STORAGE_REG.LBA: {
        w = this.lba;
        break;
      }
      case STORAGE_REG.BLOCKS: {
        w = this.media?.blocks ?? 0;
        break;
      }
      default: {
        w = 0;
      }
    }
    return (w >>> (8 * (off & 3))) & 0xff;
  }

  write(off: number, val: number): void {
    if (off >= STORAGE_BUF) {
      if (off < STORAGE_BUF + BLOCK_BYTES) {
        this.buf[off - STORAGE_BUF] = val & 0xff;
      }
      return;
    }
    if (
      off === STORAGE_REG.LBA ||
      off === STORAGE_REG.LBA + 1 ||
      off === STORAGE_REG.LBA + 2 ||
      off === STORAGE_REG.LBA + 3
    ) {
      this.regs[off] = val & 0xff;
    } else if (off === STORAGE_REG.CMD) {
      this.start(val & 0xff); // the command fires on the low byte, after the LBA word has landed
    }
  }

  private start(cmd: number): void {
    const m = this.media;
    const { lba } = this;
    if (this.busy > 0 || !m || (cmd !== 1 && cmd !== 2) || lba >= m.blocks) {
      this.error = true;
      return;
    }
    this.error = false;
    this.cmd = cmd;
    this.active = true;
    if (cmd === 2) {
      this.latch.set(this.buf);
    }
    const seq = lba === this.lastLba + 1,
      seek = seq ? 0 : m.seekTicks(this.head, lba);
    this.busy = seek + m.blockTicks;
    this.log.push({
      seq: ++this.seq,
      op: cmd === 2 ? 'w' : 'r',
      lba,
      seek,
      xfer: m.blockTicks,
      queued: this.queueLoad() - 1,
    });
    if (this.log.length > CMD_LOG) {
      this.log.shift();
    }
    m.commands++;
  }

  tick(): void {
    if (this.busy <= 0) {
      return;
    }
    const m = this.media;
    if (!m) {
      this.busy = 0;
      return;
    }
    m.busyTicks++;
    if (--this.busy > 0) {
      return;
    }
    const { lba } = this;
    const at = lba * BLOCK_BYTES;
    if (this.cmd === 1) {
      this.buf.set(m.data.subarray(at, at + BLOCK_BYTES));
      m.bytesRead += BLOCK_BYTES;
    } else {
      m.data.set(this.latch, at);
      m.markUsed(lba);
      m.bytesWritten += BLOCK_BYTES;
      m.noteWrite(lba);
    }
    this.lastLba = lba;
    this.head = lba;
    this.cmd = 0;
  }

  /** Whether the port did anything since the last call (and clear the flag). */
  takeActivity(): boolean {
    const a = this.active || this.busy > 0;
    this.active = false;
    return a;
  }
}
