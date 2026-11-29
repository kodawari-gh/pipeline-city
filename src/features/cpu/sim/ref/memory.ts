// The reference interpreter's memory.

import {
  DISPLAY_BASE,
  DISPLAY_COLS,
  DISPLAY_ROWS,
  DISPLAY_SIZE,
  RAM_BASE,
  RAM_DEFAULT_SIZE,
  STATUS_BASE,
  STATUS_SIZE,
} from '@/core/sim/memmap';

import type { Device } from '@/core/sim/hw/device';
import { Prng } from '@/core/sim/prng';
import { TpmPort } from '@/features/tpm/sim/tpm';

interface Region {
  base: number;
  bytes: Uint8Array;
  view: DataView;
}

function region(base: number, size: number): Region {
  const bytes = new Uint8Array(size);
  return { base, bytes, view: new DataView(bytes.buffer) };
}

/** Byte-addressable little-endian memory made of RAM, display and device-status regions (all plain storage for now). */
export class RefMemory {
  readonly ram: Region;
  readonly display: Region;
  readonly status: Region;
  private readonly regions: Region[];
  /** Devices with behaviour (byte access through `read` / `write`). The reference has one: an instant TPM, so a job that talks to the TPM runs here. */
  private readonly devices: Device[] = [];

  constructor(ramSize = RAM_DEFAULT_SIZE) {
    this.ram = region(RAM_BASE, ramSize);
    this.display = region(DISPLAY_BASE, DISPLAY_SIZE);
    this.status = region(STATUS_BASE, STATUS_SIZE);
    this.regions = [this.ram, this.display, this.status];
    const tpm = new TpmPort(null, this.ram.bytes, new Prng(1), true);
    tpm.configure({ measureTicks: 0, attestTicks: 0, surcharge: 0 });
    this.devices.push(tpm);
  }

  private device(addr: number, n: number): Device | null {
    for (const d of this.devices) {
      if (addr >= d.base && addr + n <= d.base + d.size) {
        return d;
      }
    }
    return null;
  }

  private regionAt(addr: number, n: number): Region | null {
    for (const r of this.regions) {
      const o = addr - r.base;
      if (o >= 0 && o + n <= r.bytes.length) {
        return r;
      }
    }
    return null;
  }

  /** Whether `addr` is a word-aligned RAM word (the only place an atomic may touch). */
  isRamWord(addr: number): boolean {
    return addr % 4 === 0 && addr >= this.ram.base && addr + 4 <= this.ram.base + this.ram.bytes.length;
  }

  /** Throws RangeError for unmapped or (word) misaligned addresses; callers wrap it into a fault. */
  load8(addr: number): number {
    const r = this.regionAt(addr, 1);
    if (!r) {
      const d = this.device(addr, 1);
      if (d) {
        return d.read(addr - d.base);
      }
      throw new RangeError(`load8 from unmapped address 0x${addr.toString(16)}`);
    }
    return r.bytes[addr - r.base] ?? 0;
  }
  load32(addr: number): number {
    if (addr % 4 !== 0) {
      throw new RangeError(`misaligned word access at 0x${addr.toString(16)}`);
    }
    const r = this.regionAt(addr, 4);
    if (!r) {
      const d = this.device(addr, 4);
      if (d) {
        return (
          (d.read(addr - d.base) |
            (d.read(addr - d.base + 1) << 8) |
            (d.read(addr - d.base + 2) << 16) |
            (d.read(addr - d.base + 3) << 24)) >>>
          0
        );
      }
      throw new RangeError(`load32 from unmapped address 0x${addr.toString(16)}`);
    }
    return r.view.getUint32(addr - r.base, true);
  }
  store8(addr: number, v: number): void {
    const r = this.regionAt(addr, 1);
    if (!r) {
      const d = this.device(addr, 1);
      if (d) {
        d.write(addr - d.base, v & 0xff);
        return;
      }
      throw new RangeError(`store8 to unmapped address 0x${addr.toString(16)}`);
    }
    r.bytes[addr - r.base] = v & 0xff;
  }
  store32(addr: number, v: number): void {
    if (addr % 4 !== 0) {
      throw new RangeError(`misaligned word access at 0x${addr.toString(16)}`);
    }
    const r = this.regionAt(addr, 4);
    if (!r) {
      const d = this.device(addr, 4);
      if (d) {
        for (let k = 0; k < 4; k++) {
          d.write(addr - d.base + k, (v >>> (8 * k)) & 0xff);
        }
        return;
      }
      throw new RangeError(`store32 to unmapped address 0x${addr.toString(16)}`);
    }
    r.view.setUint32(addr - r.base, v >>> 0, true);
  }

  loadWords(addr: number, words: Uint32Array): void {
    for (const [k, w] of words.entries()) {
      this.store32(addr + 4 * k, w);
    }
  }

  /** Display contents as rows of text (trailing NULs/spaces trimmed, trailing empty rows dropped). */
  displayText(): string {
    const rows: string[] = [];
    for (let y = 0; y < DISPLAY_ROWS; y++) {
      let s = '';
      for (let x = 0; x < DISPLAY_COLS; x++) {
        const b = this.display.bytes[y * DISPLAY_COLS + x] ?? 0;
        s += b === 0 ? ' ' : String.fromCodePoint(b);
      }
      rows.push(s.trimEnd());
    }
    while (rows.length > 0 && rows.at(-1) === '') {
      rows.pop();
    }
    return rows.join('\n');
  }
}
