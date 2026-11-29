// Which device a bus address belongs to (where the CPU's die shows an access to it, and the chains of hops: busmap.ts).

import {
  DISPLAY_BASE,
  DISPLAY_SIZE,
  GPU_BASE,
  GPU_PORTS,
  GPU_STRIDE,
  INTC_BASE,
  INTC_SIZE,
  MMU_BASE,
  MMU_SIZE,
  MPU_BASE,
  MPU_SIZE,
  NPU_BASE,
  NPU_PORTS,
  NPU_STRIDE,
  PCH_BASE,
  TIMER_BASE,
  TIMER_SIZE,
  PCH_KEY_WINDOW,
  PCH_KEY_WINDOW_SIZE,
  PCH_RESULT_WINDOW,
  PCH_RESULT_WORDS,
  STORAGE_BASE,
  STORAGE_PORTS,
  STORAGE_STRIDE,
  TPM_BASE,
  TPM_SIZE,
} from '@/core/sim/memmap';

/** The part a bus address belongs to (everything but RAM is memory-mapped, and the CPU moves every word itself: there is no DMA). */
export type DeviceHit =
  | { kind: 'drive'; slot: string }
  | { kind: 'card'; slot: string }
  | { kind: 'key' }
  | { kind: 'tpm' }
  | { kind: 'display' }
  | { kind: 'chipset' }
  // on the CPU's die (the die view shows them: `PlanView.poke`)
  | { kind: 'intc' }
  | { kind: 'timer' }
  | { kind: 'mpu' }
  | { kind: 'mmu' };

/**
 * The device whose window holds `addr`: a drive's registers and block buffer, a graphics or AI card's registers and memory (the NPU in slot k
 * is at the slot's `pcie<k>`), the plugged key's program and result words, the TPM on its header, the text display, the chipset's own
 * registers, and the units on the CPU's own die (interrupt controller, timer, MPU, MMU: no trace on the board, the die view shows them); null for RAM.
 */
export function deviceAt(addr: number): DeviceHit | null {
  const a = addr >>> 0,
    within = (base: number, size: number) => a >= base && a < base + size;
  if (within(STORAGE_BASE, STORAGE_PORTS.length * STORAGE_STRIDE)) {
    return { kind: 'drive', slot: String(STORAGE_PORTS[Math.floor((a - STORAGE_BASE) / STORAGE_STRIDE)]) };
  }
  if (within(GPU_BASE, GPU_PORTS.length * GPU_STRIDE)) {
    return { kind: 'card', slot: String(GPU_PORTS[Math.floor((a - GPU_BASE) / GPU_STRIDE)]) };
  }
  if (within(NPU_BASE, NPU_PORTS.length * NPU_STRIDE)) {
    return { kind: 'card', slot: `pcie${Math.floor((a - NPU_BASE) / NPU_STRIDE)}` };
  }
  if (
    within(PCH_BASE + PCH_KEY_WINDOW, PCH_KEY_WINDOW_SIZE) ||
    within(PCH_BASE + PCH_RESULT_WINDOW, PCH_RESULT_WORDS * 4)
  ) {
    return { kind: 'key' };
  }
  if (within(PCH_BASE, PCH_KEY_WINDOW)) {
    return { kind: 'chipset' };
  }
  if (within(TPM_BASE, TPM_SIZE)) {
    return { kind: 'tpm' };
  }
  if (within(DISPLAY_BASE, DISPLAY_SIZE)) {
    return { kind: 'display' };
  }
  if (within(INTC_BASE, INTC_SIZE)) {
    return { kind: 'intc' };
  }
  if (within(TIMER_BASE, TIMER_SIZE)) {
    return { kind: 'timer' };
  }
  if (within(MPU_BASE, MPU_SIZE)) {
    return { kind: 'mpu' };
  }
  if (within(MMU_BASE, MMU_SIZE)) {
    return { kind: 'mmu' };
  }
  return null;
}

/** An access to an AI card's window: the PCIe slot of the card and the offset in the window (registers below `NPU_MEM`, card memory from it), or null for any other address. */
export function npuAccess(addr: number): { slot: string; off: number } | null {
  const a = addr >>> 0;
  if (a < NPU_BASE || a >= NPU_BASE + NPU_PORTS.length * NPU_STRIDE) {
    return null;
  }
  return { slot: `pcie${Math.floor((a - NPU_BASE) / NPU_STRIDE)}`, off: (a - NPU_BASE) % NPU_STRIDE };
}
